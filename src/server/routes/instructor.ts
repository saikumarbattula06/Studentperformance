import { Difficulty, Prisma, QuestionStatus } from '@prisma/client';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { getInstructorDashboard } from '../lib/analytics';
import { generateMcqsWithAi } from '../lib/ai';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { finalizeIfExpired } from '../lib/grading';
import { notifyCourseStudents } from '../lib/notifications';
import { generateReportPdfBuffer } from '../lib/pdf';
import { prisma } from '../lib/prisma';
import {
  attachQuestionWithSnapshotTx,
  detachQuestionFromAssessmentTx,
  lockAssessmentSnapshotsTx,
  normalizeText,
} from '../lib/questionBank';
import { buildCsv, generateReport, reportQuerySchema, sanitizeCsvFilename } from '../lib/reports';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';

const router = Router();
router.use(requireAuth, requireRole('INSTRUCTOR'));

// Ownership helpers
export async function assertInstructorOwnsCourse(courseId: string, instructorId: string) {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) throw new AppError(404, 'Course not found', 'NOT_FOUND');
  if (course.instructorId !== instructorId) {
    throw new AppError(403, 'You do not have access to this course', 'FORBIDDEN');
  }
  return course;
}

async function assertInstructorOwnsTopic(topicId: string, instructorId: string) {
  const topic = await prisma.topic.findUnique({
    where: { id: topicId },
    include: { course: true },
  });
  if (!topic) throw new AppError(404, 'Topic not found', 'NOT_FOUND');
  if (topic.course.instructorId !== instructorId) {
    throw new AppError(403, 'You do not have access to this topic', 'FORBIDDEN');
  }
  return topic;
}

async function assertInstructorOwnsMaterial(materialId: string, instructorId: string) {
  const material = await prisma.material.findUnique({
    where: { id: materialId },
    include: { topic: { include: { course: true } } },
  });
  if (!material) throw new AppError(404, 'Material not found', 'NOT_FOUND');
  if (material.topic.course.instructorId !== instructorId) {
    throw new AppError(403, 'You do not have access to this material', 'FORBIDDEN');
  }
  return material;
}

async function assertInstructorOwnsQuestion(questionId: string, instructorId: string) {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
    include: {
      topic: { include: { course: true } },
      assessmentQuestions: { include: { assessment: { select: { isPublished: true } } } },
    },
  });
  if (!question) throw new AppError(404, 'Question not found', 'NOT_FOUND');
  if (question.topic.course.instructorId !== instructorId) {
    throw new AppError(403, 'You do not have access to this question', 'FORBIDDEN');
  }
  return question;
}

// Per-instructor rate limiter for AI generation to protect free-tier quota
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 6,
  keyGenerator: (req) => req.user?.id || req.ip || 'anon',
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI generation rate limit reached (max 6 requests/minute). Please wait.' },
});

// ============================================
// COURSES
// ============================================

router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const dashboard = await getInstructorDashboard(req.user!.id);
    res.json(dashboard);
  })
);

router.get(
  '/courses',
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const courses = await prisma.course.findMany({
      where: {
        instructorId: req.user!.id,
        ...(search
          ? {
              OR: [
                { code: { contains: search, mode: 'insensitive' } },
                { title: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { enrollments: true, topics: true, assessments: true },
        },
      },
    });

    res.json({ courses });
  })
);

router.get(
  '/courses/:courseId',
  asyncHandler(async (req, res) => {
    const course = await assertInstructorOwnsCourse(req.params.courseId, req.user!.id);
    const details = await prisma.course.findUnique({
      where: { id: course.id },
      include: {
        enrollments: {
          include: {
            student: { select: { id: true, name: true, email: true, isActive: true } },
          },
          orderBy: { enrolledAt: 'desc' },
        },
        topics: {
          orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }],
          include: {
            materials: { orderBy: { createdAt: 'desc' } },
            _count: { select: { questions: true } },
          },
        },
        assessments: {
          orderBy: { createdAt: 'desc' },
          include: {
            _count: { select: { questions: true, attempts: true } },
          },
        },
      },
    });

    res.json({ course: details });
  })
);

// ============================================
// TOPICS
// ============================================

const topicSchema = z.object({
  title: z.string().trim().min(2, 'Topic title must be at least 2 characters').max(150),
  description: z.string().trim().max(1000).default(''),
  orderIndex: z.coerce.number().int().min(0).default(0),
});

router.post(
  '/courses/:courseId/topics',
  validateBody(topicSchema),
  asyncHandler(async (req, res) => {
    const course = await assertInstructorOwnsCourse(req.params.courseId, req.user!.id);
    const body = req.body as z.infer<typeof topicSchema>;
    const topic = await prisma.topic.create({
      data: {
        courseId: course.id,
        title: body.title,
        description: body.description,
        orderIndex: body.orderIndex,
      },
      include: {
        materials: true,
        _count: { select: { questions: true } },
      },
    });
    res.status(201).json({ topic });
  })
);

router.patch(
  '/topics/:topicId',
  validateBody(topicSchema.partial()),
  asyncHandler(async (req, res) => {
    const topic = await assertInstructorOwnsTopic(req.params.topicId, req.user!.id);
    const body = req.body as Partial<z.infer<typeof topicSchema>>;
    const updated = await prisma.topic.update({
      where: { id: topic.id },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.orderIndex !== undefined ? { orderIndex: body.orderIndex } : {}),
      },
      include: { materials: true, _count: { select: { questions: true } } },
    });
    res.json({ topic: updated });
  })
);

router.delete(
  '/topics/:topicId',
  asyncHandler(async (req, res) => {
    const topic = await assertInstructorOwnsTopic(req.params.topicId, req.user!.id);
    await prisma.topic.delete({ where: { id: topic.id } });
    res.json({ ok: true });
  })
);

// ============================================
// MATERIALS
// ============================================

const materialSchema = z
  .object({
    title: z.string().trim().min(2, 'Material title is required').max(150),
    type: z.enum(['TEXT', 'LINK']),
    content: z.string().trim().max(15000).optional().nullable(),
    url: z.string().trim().max(1000).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'TEXT' && (!data.content || data.content.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['content'],
        message: 'Text material content must be at least 5 characters',
      });
    }
    if (data.type === 'LINK') {
      if (!data.url) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['url'], message: 'URL is required for link materials' });
        return;
      }
      try {
        const parsed = new URL(data.url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('bad protocol');
        }
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['url'], message: 'Enter a valid http:// or https:// URL' });
      }
    }
  });

router.post(
  '/topics/:topicId/materials',
  validateBody(materialSchema),
  asyncHandler(async (req, res) => {
    const topic = await assertInstructorOwnsTopic(req.params.topicId, req.user!.id);
    const body = req.body as z.infer<typeof materialSchema>;
    const material = await prisma.material.create({
      data: {
        topicId: topic.id,
        title: body.title,
        type: body.type,
        content: body.type === 'TEXT' ? body.content || '' : body.content || null,
        url: body.type === 'LINK' ? body.url || null : null,
      },
    });
    res.status(201).json({ material });
  })
);

router.patch(
  '/materials/:materialId',
  validateBody(materialSchema),
  asyncHandler(async (req, res) => {
    const material = await assertInstructorOwnsMaterial(req.params.materialId, req.user!.id);
    const body = req.body as z.infer<typeof materialSchema>;
    const updated = await prisma.material.update({
      where: { id: material.id },
      data: {
        title: body.title,
        type: body.type,
        content: body.type === 'TEXT' ? body.content || '' : body.content || null,
        url: body.type === 'LINK' ? body.url || null : null,
      },
    });
    res.json({ material: updated });
  })
);

router.delete(
  '/materials/:materialId',
  asyncHandler(async (req, res) => {
    const material = await assertInstructorOwnsMaterial(req.params.materialId, req.user!.id);
    await prisma.material.delete({ where: { id: material.id } });
    res.json({ ok: true });
  })
);

// ============================================
// QUESTIONS & AI MCQ GENERATION
// ============================================

const questionFieldsSchema = z.object({
  prompt: z.string().trim().min(5, 'Question prompt must be at least 5 characters').max(1000),
  options: z
    .array(z.string().trim().min(1, 'All 4 options are required').max(400))
    .length(4, 'Provide exactly 4 options')
    .refine(
      (opts) => new Set(opts.map((o) => o.toLowerCase())).size === 4,
      'All 4 options must be distinct'
    ),
  correctIndex: z.coerce.number().int().min(0).max(3),
  explanation: z.string().trim().max(1000).default(''),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).default('MEDIUM'),
  status: z.enum(['DRAFT', 'APPROVED', 'REJECTED']).optional(),
});

const generateQuestionsSchema = z.object({
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).default('MEDIUM'),
  count: z.coerce.number().int().min(1).max(10).default(3),
  materialId: z.string().trim().optional().nullable(),
  materialText: z.string().trim().max(8000).optional(),
});

const statusUpdateSchema = z.object({
  status: z.enum(['DRAFT', 'APPROVED', 'REJECTED']),
});

router.get(
  '/courses/:courseId/questions',
  asyncHandler(async (req, res) => {
    const course = await assertInstructorOwnsCourse(req.params.courseId, req.user!.id);
    const topicId = typeof req.query.topicId === 'string' ? req.query.topicId.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : '';
    const difficulty = typeof req.query.difficulty === 'string' ? req.query.difficulty.toUpperCase() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const where: Prisma.QuestionWhereInput = {
      topic: { courseId: course.id },
    };
    if (topicId) where.topicId = topicId;
    if (status === 'DRAFT' || status === 'APPROVED' || status === 'REJECTED') {
      where.status = status as QuestionStatus;
    }
    if (difficulty === 'EASY' || difficulty === 'MEDIUM' || difficulty === 'HARD') {
      where.difficulty = difficulty as Difficulty;
    }
    if (search) {
      where.prompt = { contains: search, mode: 'insensitive' };
    }

    const questions = await prisma.question.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      include: {
        topic: { select: { id: true, title: true } },
        _count: { select: { assessmentQuestions: true } },
      },
    });

    res.json({ questions });
  })
);

router.post(
  '/topics/:topicId/questions',
  validateBody(questionFieldsSchema),
  asyncHandler(async (req, res) => {
    const topic = await assertInstructorOwnsTopic(req.params.topicId, req.user!.id);
    const body = req.body as z.infer<typeof questionFieldsSchema>;

    const question = await prisma.$transaction(async (tx) => {
      const created = await tx.question.create({
        data: {
          topicId: topic.id,
          createdById: req.user!.id,
          prompt: body.prompt,
          normalizedPrompt: normalizeText(body.prompt),
          options: body.options,
          correctIndex: body.correctIndex,
          explanation: body.explanation,
          difficulty: body.difficulty,
          source: 'MANUAL',
          status: body.status ?? 'DRAFT',
          currentVersion: 1,
        },
        include: { topic: { select: { id: true, title: true } } },
      });

      await tx.questionVersion.create({
        data: {
          questionId: created.id,
          versionNumber: 1,
          prompt: created.prompt,
          options: created.options as Prisma.InputJsonValue,
          correctIndex: created.correctIndex,
          explanation: created.explanation,
          difficulty: created.difficulty,
          changedById: req.user!.id,
          changeNote: 'Initial creation',
        },
      });

      return created;
    });

    res.status(201).json({ question });
  })
);

router.post(
  '/topics/:topicId/questions/generate',
  aiLimiter,
  validateBody(generateQuestionsSchema),
  asyncHandler(async (req, res) => {
    const topic = await assertInstructorOwnsTopic(req.params.topicId, req.user!.id);
    const body = req.body as z.infer<typeof generateQuestionsSchema>;

    let referenceText = body.materialText || '';
    if (body.materialId) {
      const material = await prisma.material.findFirst({
        where: { id: body.materialId, topicId: topic.id },
      });
      if (!material) throw new AppError(404, 'Selected material not found in this topic', 'NOT_FOUND');
      referenceText = [material.title, material.content, referenceText].filter(Boolean).join('\n\n');
    }

    const generated = await generateMcqsWithAi({
      courseTitle: topic.course.title,
      topicTitle: topic.title,
      topicDescription: topic.description,
      difficulty: body.difficulty,
      count: body.count,
      materialText: referenceText || undefined,
    });

    // All AI-generated questions are saved as DRAFT for instructor review.
    const saved = await prisma.$transaction(async (tx) => {
      const results = [];
      for (const q of generated) {
        const created = await tx.question.create({
          data: {
            topicId: topic.id,
            createdById: req.user!.id,
            prompt: q.prompt,
            normalizedPrompt: normalizeText(q.prompt),
            options: q.options,
            correctIndex: q.correctIndex,
            explanation: q.explanation || '',
            difficulty: q.difficulty || body.difficulty,
            source: 'AI',
            status: 'DRAFT',
            currentVersion: 1,
          },
          include: { topic: { select: { id: true, title: true } } },
        });
        await tx.questionVersion.create({
          data: {
            questionId: created.id,
            versionNumber: 1,
            prompt: created.prompt,
            options: created.options as Prisma.InputJsonValue,
            correctIndex: created.correctIndex,
            explanation: created.explanation,
            difficulty: created.difficulty,
            changedById: req.user!.id,
            changeNote: 'AI-generated draft',
          },
        });
        results.push(created);
      }
      return results;
    }, { maxWait: 10000, timeout: 30000 });

    res.status(201).json({
      count: saved.length,
      questions: saved,
      message: `${saved.length} draft question(s) generated. Review and approve before adding to assessments.`,
    });
  })
);

router.patch(
  '/questions/:questionId',
  validateBody(questionFieldsSchema),
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsQuestion(req.params.questionId, req.user!.id);
    const isLocked = existing.assessmentQuestions.some((aq) => aq.assessment.isPublished);
    if (isLocked) {
      throw new AppError(409, 'This question is locked because it belongs to a published assessment.', 'QUESTION_LOCKED');
    }

    const body = req.body as z.infer<typeof questionFieldsSchema>;
    const question = await prisma.$transaction(async (tx) => {
      const nextVersion = existing.currentVersion + 1;
      const updated = await tx.question.update({
        where: { id: existing.id },
        data: {
          prompt: body.prompt,
          normalizedPrompt: normalizeText(body.prompt),
          options: body.options,
          correctIndex: body.correctIndex,
          explanation: body.explanation,
          difficulty: body.difficulty,
          currentVersion: nextVersion,
          ...(body.status ? { status: body.status } : {}),
        },
        include: { topic: { select: { id: true, title: true } } },
      });

      await tx.questionVersion.create({
        data: {
          questionId: existing.id,
          versionNumber: nextVersion,
          prompt: updated.prompt,
          options: updated.options as Prisma.InputJsonValue,
          correctIndex: updated.correctIndex,
          explanation: updated.explanation,
          difficulty: updated.difficulty,
          changedById: req.user!.id,
          changeNote: 'Updated question details',
        },
      });

      return updated;
    });

    res.json({ question });
  })
);

router.patch(
  '/questions/:questionId/status',
  validateBody(statusUpdateSchema),
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsQuestion(req.params.questionId, req.user!.id);
    const { status } = req.body as z.infer<typeof statusUpdateSchema>;
    const isLocked = existing.assessmentQuestions.some((aq) => aq.assessment.isPublished);
    if (isLocked && status !== 'APPROVED') {
      throw new AppError(409, 'Cannot unapprove a question used in a published assessment.', 'QUESTION_LOCKED');
    }

    const question = await prisma.question.update({
      where: { id: existing.id },
      data: { status },
      include: { topic: { select: { id: true, title: true } } },
    });

    res.json({ question });
  })
);

router.delete(
  '/questions/:questionId',
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsQuestion(req.params.questionId, req.user!.id);
    if (existing.assessmentQuestions.length > 0) {
      throw new AppError(
        409,
        'Remove this question from all assessments before deleting it.',
        'QUESTION_IN_USE'
      );
    }
    await prisma.question.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  })
);

// ============================================
// ASSESSMENTS
// ============================================

async function assertInstructorOwnsAssessment(assessmentId: string, instructorId: string) {
  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    include: {
      course: true,
      questions: {
        orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
        include: {
          question: {
            include: { topic: { select: { id: true, title: true } } },
          },
        },
      },
      _count: { select: { attempts: true } },
    },
  });
  if (!assessment) throw new AppError(404, 'Assessment not found', 'NOT_FOUND');
  if (assessment.course.instructorId !== instructorId) {
    throw new AppError(403, 'You do not have access to this assessment', 'FORBIDDEN');
  }
  return assessment;
}

const createAssessmentSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
  description: z.string().trim().max(1000).default(''),
  durationMinutes: z.coerce.number().int().min(1, 'Duration must be at least 1 minute').max(300),
  passingMarks: z.coerce.number().min(0, 'Passing marks cannot be negative').max(10000),
});

const updateAssessmentSchema = createAssessmentSchema.partial();

const addAssessmentQuestionSchema = z.object({
  questionId: z.string().trim().min(1, 'Select a question'),
  marks: z.coerce.number().positive('Marks must be greater than 0').max(1000).default(1),
  orderIndex: z.coerce.number().int().min(0).optional(),
});

function formatAssessmentDetail(a: Awaited<ReturnType<typeof assertInstructorOwnsAssessment>>) {
  const totalMarks = a.questions.reduce((sum, aq) => sum + aq.marks, 0);
  return {
    id: a.id,
    courseId: a.courseId,
    title: a.title,
    description: a.description,
    durationMinutes: a.durationMinutes,
    passingMarks: a.passingMarks,
    totalMarks,
    isPublished: a.isPublished,
    resultsReleased: a.resultsReleased,
    publishedAt: a.publishedAt,
    resultsReleasedAt: a.resultsReleasedAt,
    createdAt: a.createdAt,
    _count: { questions: a.questions.length, attempts: a._count.attempts },
    questions: a.questions.map((aq) => ({
      id: aq.id,
      questionId: aq.questionId,
      questionVersionId: aq.questionVersionId,
      orderIndex: aq.orderIndex,
      marks: aq.marks,
      question: {
        id: aq.question.id,
        prompt: a.isPublished ? (aq.snapshotPrompt ?? aq.question.prompt) : aq.question.prompt,
        options: a.isPublished ? (aq.snapshotOptions ?? aq.question.options) : aq.question.options,
        correctIndex: a.isPublished
          ? (aq.snapshotCorrectIndex ?? aq.question.correctIndex)
          : aq.question.correctIndex,
        difficulty: a.isPublished
          ? (aq.snapshotDifficulty ?? aq.question.difficulty)
          : aq.question.difficulty,
        status: aq.question.status,
        topic: aq.question.topic,
      },
    })),
  };
}

router.post(
  '/courses/:courseId/assessments',
  validateBody(createAssessmentSchema),
  asyncHandler(async (req, res) => {
    const course = await assertInstructorOwnsCourse(req.params.courseId, req.user!.id);
    const body = req.body as z.infer<typeof createAssessmentSchema>;

    const created = await prisma.assessment.create({
      data: {
        courseId: course.id,
        title: body.title,
        description: body.description,
        durationMinutes: body.durationMinutes,
        passingMarks: body.passingMarks,
      },
    });

    const assessment = await assertInstructorOwnsAssessment(created.id, req.user!.id);
    res.status(201).json({ assessment: formatAssessmentDetail(assessment) });
  })
);

router.get(
  '/assessments/:assessmentId',
  asyncHandler(async (req, res) => {
    const assessment = await assertInstructorOwnsAssessment(req.params.assessmentId, req.user!.id);
    res.json({ assessment: formatAssessmentDetail(assessment) });
  })
);

router.patch(
  '/assessments/:assessmentId',
  validateBody(updateAssessmentSchema),
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsAssessment(req.params.assessmentId, req.user!.id);
    if (existing.isPublished) {
      throw new AppError(409, 'Published assessments are locked and cannot be edited.', 'ASSESSMENT_LOCKED');
    }

    const body = req.body as z.infer<typeof updateAssessmentSchema>;
    await prisma.assessment.update({
      where: { id: existing.id },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.durationMinutes !== undefined ? { durationMinutes: body.durationMinutes } : {}),
        ...(body.passingMarks !== undefined ? { passingMarks: body.passingMarks } : {}),
      },
    });

    const updated = await assertInstructorOwnsAssessment(existing.id, req.user!.id);
    res.json({ assessment: formatAssessmentDetail(updated) });
  })
);

router.post(
  '/assessments/:assessmentId/questions',
  validateBody(addAssessmentQuestionSchema),
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsAssessment(req.params.assessmentId, req.user!.id);
    if (existing.isPublished) {
      throw new AppError(409, 'Cannot add questions to a published assessment.', 'ASSESSMENT_LOCKED');
    }

    const body = req.body as z.infer<typeof addAssessmentQuestionSchema>;
    const question = await prisma.question.findUnique({
      where: { id: body.questionId },
      include: { topic: { select: { courseId: true } } },
    });

    if (!question || question.topic.courseId !== existing.courseId) {
      throw new AppError(404, 'Question not found in this course', 'NOT_FOUND');
    }
    if (question.status !== 'APPROVED') {
      throw new AppError(400, 'Only APPROVED questions can be added to assessments', 'QUESTION_NOT_APPROVED');
    }

    const alreadyAdded = await prisma.assessmentQuestion.findUnique({
      where: {
        assessmentId_questionId: {
          assessmentId: existing.id,
          questionId: question.id,
        },
      },
    });
    if (alreadyAdded) {
      throw new AppError(409, 'This question is already in the assessment', 'DUPLICATE_QUESTION');
    }

    await prisma.$transaction((tx) =>
      attachQuestionWithSnapshotTx(tx, {
        assessmentId: existing.id,
        courseId: existing.courseId,
        questionId: question.id,
        marks: body.marks,
        orderIndex: body.orderIndex ?? existing.questions.length,
        actorId: req.user!.id,
      })
    , { maxWait: 10000, timeout: 20000 });

    const updated = await assertInstructorOwnsAssessment(existing.id, req.user!.id);
    res.status(201).json({ assessment: formatAssessmentDetail(updated) });
  })
);

router.delete(
  '/assessments/:assessmentId/questions/:questionId',
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsAssessment(req.params.assessmentId, req.user!.id);
    if (existing.isPublished) {
      throw new AppError(409, 'Cannot remove questions from a published assessment.', 'ASSESSMENT_LOCKED');
    }

    const deletedCount = await prisma.$transaction((tx) =>
      detachQuestionFromAssessmentTx(tx, {
        assessmentId: existing.id,
        questionId: req.params.questionId,
      })
    , { maxWait: 10000, timeout: 20000 });
    if (deletedCount === 0) {
      throw new AppError(404, 'Question is not part of this assessment', 'NOT_FOUND');
    }

    const updated = await assertInstructorOwnsAssessment(existing.id, req.user!.id);
    res.json({ assessment: formatAssessmentDetail(updated) });
  })
);

router.post(
  '/assessments/:assessmentId/publish',
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsAssessment(req.params.assessmentId, req.user!.id);
    if (existing.isPublished) {
      throw new AppError(409, 'Assessment is already published.', 'ALREADY_PUBLISHED');
    }
    if (existing.questions.length === 0) {
      throw new AppError(400, 'Add at least one approved question before publishing.', 'NO_QUESTIONS');
    }
    const unapproved = existing.questions.find((aq) => aq.question.status !== 'APPROVED');
    if (unapproved) {
      throw new AppError(400, 'All questions must be APPROVED before publishing.', 'QUESTION_NOT_APPROVED');
    }
    const totalMarks = existing.questions.reduce((sum, aq) => sum + aq.marks, 0);
    if (existing.passingMarks > totalMarks) {
      throw new AppError(
        400,
        `Passing marks (${existing.passingMarks}) cannot exceed total marks (${totalMarks}).`,
        'INVALID_PASSING_MARKS'
      );
    }

    await prisma.$transaction(async (tx) => {
      await lockAssessmentSnapshotsTx(tx, existing.id, req.user!.id);
      await tx.assessment.update({
        where: { id: existing.id },
        data: { isPublished: true, publishedAt: new Date() },
      });
    }, { maxWait: 10000, timeout: 30000 });

    await notifyCourseStudents({
      courseId: existing.courseId,
      type: 'ASSESSMENT_REMINDER',
      title: `New Assessment: ${existing.title}`,
      message: `A new assessment (${existing.durationMinutes} min) has been published in ${existing.course.code}.`,
      link: `/student/courses/${existing.courseId}`,
    });

    const updated = await assertInstructorOwnsAssessment(existing.id, req.user!.id);
    res.json({ assessment: formatAssessmentDetail(updated) });
  })
);

router.post(
  '/assessments/:assessmentId/release-results',
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsAssessment(req.params.assessmentId, req.user!.id);
    if (!existing.isPublished) {
      throw new AppError(400, 'Publish the assessment before releasing results.', 'NOT_PUBLISHED');
    }

    // Finalize any expired in-progress attempts before releasing results.
    const inProgress = await prisma.attempt.findMany({
      where: { assessmentId: existing.id, status: 'IN_PROGRESS' },
      select: { id: true },
    });
    for (const att of inProgress) {
      await finalizeIfExpired(att.id);
    }

    await prisma.assessment.update({
      where: { id: existing.id },
      data: {
        resultsReleased: true,
        resultsReleasedAt: existing.resultsReleasedAt ?? new Date(),
      },
    });

    await notifyCourseStudents({
      courseId: existing.courseId,
      type: 'RESULT_RELEASED',
      title: `Results Released: ${existing.title}`,
      message: `Your graded results and explanations for "${existing.title}" are now available.`,
      link: '/student',
    });

    const updated = await assertInstructorOwnsAssessment(existing.id, req.user!.id);
    res.json({ assessment: formatAssessmentDetail(updated) });
  })
);

// ============================================
// REPORTS (scoped to instructor's own courses)
// ============================================

router.get(
  '/reports',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const filters = req.query as unknown as z.infer<typeof reportQuerySchema>;
    const report = await generateReport({ filters, instructorId: req.user!.id });
    res.json(report);
  })
);

router.get(
  '/reports/export',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const filters = req.query as unknown as z.infer<typeof reportQuerySchema>;
    const report = await generateReport({ filters, instructorId: req.user!.id });
    const csv = buildCsv(report.columns, report.rows);
    const filename = sanitizeCsvFilename('instructor-report', report.type);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(`\uFEFF${csv}`);
  })
);

router.get(
  '/reports/export-pdf',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const filters = req.query as unknown as z.infer<typeof reportQuerySchema>;
    const report = await generateReport({ filters, instructorId: req.user!.id });
    const pdf = await generateReportPdfBuffer(report);
    const filename = sanitizeCsvFilename('instructor-report', report.type).replace(/\.csv$/, '.pdf');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(pdf);
  })
);

export default router;
