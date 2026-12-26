import { Difficulty, Prisma, QuestionStatus } from '@prisma/client';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import {
  attachQuestionWithSnapshotTx,
  DEFAULT_SIMILARITY_THRESHOLD,
  EXPECTED_CSV_HEADERS,
  findDuplicateQuestions,
  normalizeText,
  parseCsvRowsToObjects,
  shuffleArray,
  validateBulkQuestionRows,
} from '../lib/questionBank';
import { buildCsv } from '../lib/reports';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { assertInstructorOwnsCourse } from './instructor';

const router = Router();
router.use(requireAuth, requireRole('INSTRUCTOR'));

const importLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  keyGenerator: (req) => req.user?.id || req.ip || 'anon',
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many import requests. Please wait a minute and try again.' },
});

const TAG_COLORS = ['indigo', 'blue', 'emerald', 'amber', 'purple', 'rose', 'slate'] as const;

async function assertInstructorOwnsQuestion(questionId: string, instructorId: string) {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
    include: {
      topic: { include: { course: true } },
      assessmentQuestions: {
        include: { assessment: { select: { id: true, title: true, isPublished: true } } },
      },
      tagAssignments: { include: { tag: true } },
    },
  });
  if (!question) throw new AppError(404, 'Question not found', 'NOT_FOUND');
  if (question.topic.course.instructorId !== instructorId) {
    throw new AppError(403, 'You do not have access to this question', 'FORBIDDEN');
  }
  return question;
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

async function assertInstructorOwnsTag(tagId: string, instructorId: string) {
  const tag = await prisma.questionTag.findUnique({
    where: { id: tagId },
    include: { course: true, _count: { select: { assignments: true } } },
  });
  if (!tag) throw new AppError(404, 'Tag not found', 'NOT_FOUND');
  if (tag.course.instructorId !== instructorId) {
    throw new AppError(403, 'You do not have access to this tag', 'FORBIDDEN');
  }
  return tag;
}

async function assertValidTagsForCourse(tagIds: string[], courseId: string) {
  if (tagIds.length === 0) return [];
  const uniqueIds = [...new Set(tagIds)];
  const tags = await prisma.questionTag.findMany({
    where: { id: { in: uniqueIds }, courseId },
    select: { id: true },
  });
  if (tags.length !== uniqueIds.length) {
    throw new AppError(400, 'One or more tags do not belong to this course', 'INVALID_TAGS');
  }
  return uniqueIds;
}

function buildQuestionListWhere(query: Record<string, unknown>, instructorId: string): {
  where: Prisma.QuestionWhereInput;
  courseId: string;
} {
  const courseId = typeof query.courseId === 'string' ? query.courseId.trim() : '';
  const topicId = typeof query.topicId === 'string' ? query.topicId.trim() : '';
  const status = typeof query.status === 'string' ? query.status.toUpperCase() : '';
  const difficulty = typeof query.difficulty === 'string' ? query.difficulty.toUpperCase() : '';
  const questionType = typeof query.questionType === 'string' ? query.questionType.toUpperCase() : '';
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const rawTagIds = typeof query.tagIds === 'string' ? query.tagIds.trim() : '';
  const tagIds = rawTagIds
    ? rawTagIds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const andConditions: Prisma.QuestionWhereInput[] = [
    {
      topic: {
        course: {
          instructorId,
          ...(courseId ? { id: courseId } : {}),
        },
        ...(topicId ? { id: topicId } : {}),
      },
    },
  ];

  if (status === 'DRAFT' || status === 'APPROVED' || status === 'REJECTED') {
    andConditions.push({ status: status as QuestionStatus });
  }
  if (difficulty === 'EASY' || difficulty === 'MEDIUM' || difficulty === 'HARD') {
    andConditions.push({ difficulty: difficulty as Difficulty });
  }
  if (questionType) {
    andConditions.push({ questionType });
  }
  if (search) {
    andConditions.push({
      OR: [
        { prompt: { contains: search, mode: 'insensitive' } },
        { explanation: { contains: search, mode: 'insensitive' } },
        { tagAssignments: { some: { tag: { name: { contains: search, mode: 'insensitive' } } } } },
      ],
    });
  }
  // Multi-tag filtering: question must match ALL selected tags.
  for (const tagId of tagIds) {
    andConditions.push({ tagAssignments: { some: { tagId } } });
  }

  return {
    where: { AND: andConditions },
    courseId,
  };
}

function serializeQuestion(q: {
  id: string;
  topicId: string;
  questionType: string;
  prompt: string;
  options: Prisma.JsonValue;
  correctIndex: number;
  explanation: string;
  difficulty: Difficulty;
  source: string;
  status: QuestionStatus;
  currentVersion: number;
  usageCount: number;
  createdAt: Date;
  updatedAt: Date;
  topic: {
    id: string;
    title: string;
    course: { id: string; code: string; title: string };
  };
  tagAssignments?: Array<{
    tag: { id: string; name: string; color: string; courseId: string };
  }>;
  assessmentQuestions?: Array<{
    assessment: { id: string; title: string; isPublished: boolean };
  }>;
  _count?: { assessmentQuestions?: number; versions?: number; usages?: number };
}) {
  const isLocked = q.assessmentQuestions
    ? q.assessmentQuestions.some((aq) => aq.assessment.isPublished)
    : false;
  return {
    id: q.id,
    topicId: q.topicId,
    questionType: q.questionType,
    prompt: q.prompt,
    options: q.options as string[],
    correctIndex: q.correctIndex,
    explanation: q.explanation,
    difficulty: q.difficulty,
    source: q.source,
    status: q.status,
    currentVersion: q.currentVersion,
    usageCount: q.usageCount,
    isLocked,
    createdAt: q.createdAt,
    updatedAt: q.updatedAt,
    course: q.topic.course,
    topic: { id: q.topic.id, title: q.topic.title },
    tags: (q.tagAssignments ?? []).map((ta) => ({
      id: ta.tag.id,
      name: ta.tag.name,
      color: ta.tag.color,
      courseId: ta.tag.courseId,
    })),
    _count: q._count,
  };
}

// ============================================
// CONTEXT LOOKUP (COURSES, TOPICS, TAGS, DRAFT ASSESSMENTS)
// ============================================

router.get(
  '/courses',
  asyncHandler(async (req, res) => {
    const courses = await prisma.course.findMany({
      where: { instructorId: req.user!.id },
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        title: true,
        isActive: true,
        topics: {
          orderBy: [{ orderIndex: 'asc' }, { title: 'asc' }],
          select: { id: true, title: true },
        },
        questionTags: {
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            color: true,
            _count: { select: { assignments: true } },
          },
        },
        assessments: {
          where: { isPublished: false },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            title: true,
            _count: { select: { questions: true } },
          },
        },
      },
    });
    res.json({ courses });
  })
);

// ============================================
// TAG MANAGEMENT
// ============================================

const createTagSchema = z.object({
  courseId: z.string().trim().min(1, 'courseId is required'),
  name: z.string().trim().min(1, 'Tag name is required').max(40, 'Tag name must be <= 40 characters'),
  color: z.enum(TAG_COLORS).default('indigo'),
});

const updateTagSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  color: z.enum(TAG_COLORS).optional(),
});

router.get(
  '/tags',
  asyncHandler(async (req, res) => {
    const courseId = typeof req.query.courseId === 'string' ? req.query.courseId.trim() : '';
    if (courseId) {
      await assertInstructorOwnsCourse(courseId, req.user!.id);
    }

    const tags = await prisma.questionTag.findMany({
      where: {
        course: {
          instructorId: req.user!.id,
          ...(courseId ? { id: courseId } : {}),
        },
      },
      orderBy: [{ course: { code: 'asc' } }, { name: 'asc' }],
      include: {
        course: { select: { id: true, code: true, title: true } },
        _count: { select: { assignments: true } },
      },
    });

    res.json({ tags });
  })
);

router.post(
  '/tags',
  validateBody(createTagSchema),
  asyncHandler(async (req, res) => {
    const { courseId, name, color } = req.body as z.infer<typeof createTagSchema>;
    await assertInstructorOwnsCourse(courseId, req.user!.id);

    const normalizedName = normalizeText(name);
    if (!normalizedName) {
      throw new AppError(400, 'Tag name must contain alphanumeric characters', 'VALIDATION_ERROR');
    }

    const existing = await prisma.questionTag.findUnique({
      where: { courseId_normalizedName: { courseId, normalizedName } },
    });
    if (existing) {
      throw new AppError(409, `Tag "${name}" already exists in this course`, 'TAG_EXISTS');
    }

    const tag = await prisma.questionTag.create({
      data: {
        courseId,
        name,
        normalizedName,
        color,
        createdById: req.user!.id,
      },
      include: {
        course: { select: { id: true, code: true, title: true } },
        _count: { select: { assignments: true } },
      },
    });

    res.status(201).json({ tag });
  })
);

router.patch(
  '/tags/:tagId',
  validateBody(updateTagSchema),
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsTag(req.params.tagId, req.user!.id);
    const body = req.body as z.infer<typeof updateTagSchema>;

    const data: Prisma.QuestionTagUpdateInput = {};
    if (body.name !== undefined) {
      const normalizedName = normalizeText(body.name);
      if (!normalizedName) {
        throw new AppError(400, 'Tag name must contain alphanumeric characters', 'VALIDATION_ERROR');
      }
      if (normalizedName !== existing.normalizedName) {
        const conflict = await prisma.questionTag.findUnique({
          where: {
            courseId_normalizedName: { courseId: existing.courseId, normalizedName },
          },
        });
        if (conflict) {
          throw new AppError(409, `Tag "${body.name}" already exists in this course`, 'TAG_EXISTS');
        }
      }
      data.name = body.name;
      data.normalizedName = normalizedName;
    }
    if (body.color !== undefined) data.color = body.color;

    const tag = await prisma.questionTag.update({
      where: { id: existing.id },
      data,
      include: {
        course: { select: { id: true, code: true, title: true } },
        _count: { select: { assignments: true } },
      },
    });

    res.json({ tag });
  })
);

router.delete(
  '/tags/:tagId',
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsTag(req.params.tagId, req.user!.id);
    if (existing._count.assignments > 0) {
      throw new AppError(
        409,
        `Cannot delete tag "${existing.name}" because it is assigned to ${existing._count.assignments} question(s).`,
        'TAG_IN_USE'
      );
    }
    await prisma.questionTag.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  })
);

// ============================================
// DUPLICATE DETECTION
// ============================================

const checkDuplicatesSchema = z.object({
  prompt: z.string().trim().min(3, 'Enter at least 3 characters to check duplicates').max(1000),
  courseId: z.string().trim().optional(),
  excludeQuestionId: z.string().trim().optional(),
  threshold: z.coerce.number().min(0.3).max(1).default(DEFAULT_SIMILARITY_THRESHOLD),
});

router.post(
  '/check-duplicates',
  validateBody(checkDuplicatesSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof checkDuplicatesSchema>;
    if (body.courseId) {
      await assertInstructorOwnsCourse(body.courseId, req.user!.id);
    }
    const matches = await findDuplicateQuestions({
      prompt: body.prompt,
      instructorId: req.user!.id,
      courseId: body.courseId,
      excludeQuestionId: body.excludeQuestionId,
      threshold: body.threshold,
    });
    res.json({
      threshold: body.threshold,
      hasExact: matches.some((m) => m.matchType === 'EXACT'),
      hasSimilar: matches.length > 0,
      matches,
    });
  })
);

// ============================================
// CENTRALIZED QUESTION BANK CRUD
// ============================================

const questionMutationSchema = z.object({
  topicId: z.string().trim().min(1, 'Topic is required'),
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
  questionType: z.string().trim().min(2).max(30).default('MCQ'),
  tagIds: z.array(z.string().trim().min(1)).max(15).optional().default([]),
  changeNote: z.string().trim().max(250).optional(),
  ignoreDuplicates: z.boolean().optional().default(false),
});

const questionUpdateSchema = questionMutationSchema.omit({ topicId: true }).extend({
  topicId: z.string().trim().min(1).optional(),
});

router.get(
  '/questions',
  asyncHandler(async (req, res) => {
    const { where, courseId } = buildQuestionListWhere(req.query as Record<string, unknown>, req.user!.id);
    if (courseId) {
      await assertInstructorOwnsCourse(courseId, req.user!.id);
    }

    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));
    const sortBy = String(req.query.sortBy ?? 'newest');

    let orderBy: Prisma.QuestionOrderByWithRelationInput[] = [{ createdAt: 'desc' }];
    if (sortBy === 'oldest') orderBy = [{ createdAt: 'asc' }];
    else if (sortBy === 'usage') orderBy = [{ usageCount: 'desc' }, { createdAt: 'desc' }];

    const [total, items] = await prisma.$transaction([
      prisma.question.count({ where }),
      prisma.question.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          topic: {
            select: {
              id: true,
              title: true,
              course: { select: { id: true, code: true, title: true } },
            },
          },
          tagAssignments: {
            include: {
              tag: { select: { id: true, name: true, color: true, courseId: true } },
            },
          },
          assessmentQuestions: {
            select: {
              assessment: { select: { id: true, title: true, isPublished: true } },
            },
          },
          _count: { select: { versions: true, usages: true, assessmentQuestions: true } },
        },
      }),
    ]);

    res.json({
      questions: items.map(serializeQuestion),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  })
);

router.post(
  '/questions',
  validateBody(questionMutationSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof questionMutationSchema>;
    const topic = await assertInstructorOwnsTopic(body.topicId, req.user!.id);
    const validTagIds = await assertValidTagsForCourse(body.tagIds, topic.courseId);

    const duplicates = await findDuplicateQuestions({
      prompt: body.prompt,
      instructorId: req.user!.id,
      courseId: topic.courseId,
    });

    if (duplicates.length > 0 && !body.ignoreDuplicates) {
      throw new AppError(
        409,
        'Potential duplicate question(s) detected. Review matches before saving.',
        'DUPLICATE_WARNING',
        { duplicates }
      );
    }

    const question = await prisma.$transaction(async (tx) => {
      const created = await tx.question.create({
        data: {
          topicId: topic.id,
          createdById: req.user!.id,
          questionType: body.questionType.toUpperCase(),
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
          changeNote: body.changeNote || 'Initial creation',
        },
      });

      if (validTagIds.length > 0) {
        await tx.questionTagAssignment.createMany({
          data: validTagIds.map((tagId) => ({ questionId: created.id, tagId })),
          skipDuplicates: true,
        });
      }

      return tx.question.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          topic: {
            select: { id: true, title: true, course: { select: { id: true, code: true, title: true } } },
          },
          tagAssignments: {
            include: { tag: { select: { id: true, name: true, color: true, courseId: true } } },
          },
          assessmentQuestions: {
            select: { assessment: { select: { id: true, title: true, isPublished: true } } },
          },
          _count: { select: { versions: true, usages: true } },
        },
      });
    }, { maxWait: 10000, timeout: 20000 });

    res.status(201).json({
      question: serializeQuestion(question),
      duplicateWarnings: duplicates,
    });
  })
);

router.get(
  '/questions/:questionId',
  asyncHandler(async (req, res) => {
    const owned = await assertInstructorOwnsQuestion(req.params.questionId, req.user!.id);

    const detail = await prisma.question.findUniqueOrThrow({
      where: { id: owned.id },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        topic: {
          select: {
            id: true,
            title: true,
            course: { select: { id: true, code: true, title: true } },
          },
        },
        tagAssignments: {
          include: { tag: { select: { id: true, name: true, color: true, courseId: true } } },
        },
        versions: {
          orderBy: { versionNumber: 'desc' },
          include: { changedBy: { select: { id: true, name: true, email: true } } },
        },
        usages: {
          orderBy: { usedAt: 'desc' },
          include: {
            assessment: {
              select: { id: true, title: true, isPublished: true, resultsReleased: true },
            },
            course: { select: { id: true, code: true, title: true } },
          },
        },
        assessmentQuestions: {
          include: {
            assessment: { select: { id: true, title: true, isPublished: true } },
          },
        },
      },
    });

    const duplicates = await findDuplicateQuestions({
      prompt: detail.prompt,
      instructorId: req.user!.id,
      courseId: detail.topic.course.id,
      excludeQuestionId: detail.id,
    });

    res.json({
      question: {
        ...serializeQuestion(detail),
        createdBy: detail.createdBy,
        versions: detail.versions,
        usages: detail.usages,
        similarQuestions: duplicates,
      },
    });
  })
);

router.patch(
  '/questions/:questionId',
  validateBody(questionUpdateSchema),
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsQuestion(req.params.questionId, req.user!.id);
    const isLocked = existing.assessmentQuestions.some((aq) => aq.assessment.isPublished);
    if (isLocked) {
      throw new AppError(
        409,
        'This question is locked because it belongs to a published assessment. Clone it to create an editable copy.',
        'QUESTION_LOCKED'
      );
    }

    const body = req.body as z.infer<typeof questionUpdateSchema>;
    let targetTopicId = existing.topicId;
    let targetCourseId = existing.topic.courseId;

    if (body.topicId && body.topicId !== existing.topicId) {
      const nextTopic = await assertInstructorOwnsTopic(body.topicId, req.user!.id);
      if (nextTopic.courseId !== existing.topic.courseId) {
        throw new AppError(400, 'Cannot move a question across courses', 'CROSS_COURSE_FORBIDDEN');
      }
      targetTopicId = nextTopic.id;
      targetCourseId = nextTopic.courseId;
    }

    const validTagIds =
      body.tagIds !== undefined ? await assertValidTagsForCourse(body.tagIds, targetCourseId) : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      const nextVersion = existing.currentVersion + 1;
      const q = await tx.question.update({
        where: { id: existing.id },
        data: {
          topicId: targetTopicId,
          questionType: body.questionType.toUpperCase(),
          prompt: body.prompt,
          normalizedPrompt: normalizeText(body.prompt),
          options: body.options,
          correctIndex: body.correctIndex,
          explanation: body.explanation,
          difficulty: body.difficulty,
          currentVersion: nextVersion,
          ...(body.status ? { status: body.status } : {}),
        },
      });

      await tx.questionVersion.create({
        data: {
          questionId: existing.id,
          versionNumber: nextVersion,
          prompt: q.prompt,
          options: q.options as Prisma.InputJsonValue,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          difficulty: q.difficulty,
          changedById: req.user!.id,
          changeNote: body.changeNote || `Edited (v${nextVersion})`,
        },
      });

      if (validTagIds !== undefined) {
        await tx.questionTagAssignment.deleteMany({ where: { questionId: existing.id } });
        if (validTagIds.length > 0) {
          await tx.questionTagAssignment.createMany({
            data: validTagIds.map((tagId) => ({ questionId: existing.id, tagId })),
            skipDuplicates: true,
          });
        }
      }

      return tx.question.findUniqueOrThrow({
        where: { id: existing.id },
        include: {
          topic: {
            select: { id: true, title: true, course: { select: { id: true, code: true, title: true } } },
          },
          tagAssignments: {
            include: { tag: { select: { id: true, name: true, color: true, courseId: true } } },
          },
          assessmentQuestions: {
            select: { assessment: { select: { id: true, title: true, isPublished: true } } },
          },
          _count: { select: { versions: true, usages: true } },
        },
      });
    }, { maxWait: 10000, timeout: 20000 });

    res.json({ question: serializeQuestion(updated) });
  })
);

router.post(
  '/questions/:questionId/clone',
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsQuestion(req.params.questionId, req.user!.id);

    const cloned = await prisma.$transaction(async (tx) => {
      const created = await tx.question.create({
        data: {
          topicId: existing.topicId,
          createdById: req.user!.id,
          questionType: existing.questionType,
          prompt: `${existing.prompt} (Copy)`,
          normalizedPrompt: normalizeText(`${existing.prompt} (Copy)`),
          options: existing.options as Prisma.InputJsonValue,
          correctIndex: existing.correctIndex,
          explanation: existing.explanation,
          difficulty: existing.difficulty,
          source: existing.source,
          status: 'DRAFT',
          currentVersion: 1,
        },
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
          changeNote: `Cloned from question ${existing.id}`,
        },
      });

      if (existing.tagAssignments.length > 0) {
        await tx.questionTagAssignment.createMany({
          data: existing.tagAssignments.map((ta) => ({
            questionId: created.id,
            tagId: ta.tagId,
          })),
          skipDuplicates: true,
        });
      }

      return tx.question.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          topic: {
            select: { id: true, title: true, course: { select: { id: true, code: true, title: true } } },
          },
          tagAssignments: {
            include: { tag: { select: { id: true, name: true, color: true, courseId: true } } },
          },
          assessmentQuestions: {
            select: { assessment: { select: { id: true, title: true, isPublished: true } } },
          },
          _count: { select: { versions: true, usages: true } },
        },
      });
    });

    res.status(201).json({ question: serializeQuestion(cloned) });
  })
);

const statusSchema = z.object({
  status: z.enum(['DRAFT', 'APPROVED', 'REJECTED']),
});

router.patch(
  '/questions/:questionId/status',
  validateBody(statusSchema),
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsQuestion(req.params.questionId, req.user!.id);
    const { status } = req.body as z.infer<typeof statusSchema>;
    const isLocked = existing.assessmentQuestions.some((aq) => aq.assessment.isPublished);
    if (isLocked && status !== 'APPROVED') {
      throw new AppError(409, 'Cannot unapprove a question used in a published assessment.', 'QUESTION_LOCKED');
    }

    const updated = await prisma.question.update({
      where: { id: existing.id },
      data: { status },
      include: {
        topic: {
          select: { id: true, title: true, course: { select: { id: true, code: true, title: true } } },
        },
        tagAssignments: {
          include: { tag: { select: { id: true, name: true, color: true, courseId: true } } },
        },
        assessmentQuestions: {
          select: { assessment: { select: { id: true, title: true, isPublished: true } } },
        },
      },
    });

    res.json({ question: serializeQuestion(updated) });
  })
);

const assignTagsSchema = z.object({
  tagIds: z.array(z.string().trim().min(1)).max(15),
});

router.post(
  '/questions/:questionId/tags',
  validateBody(assignTagsSchema),
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsQuestion(req.params.questionId, req.user!.id);
    const { tagIds } = req.body as z.infer<typeof assignTagsSchema>;
    const validIds = await assertValidTagsForCourse(tagIds, existing.topic.courseId);

    await prisma.$transaction(async (tx) => {
      await tx.questionTagAssignment.deleteMany({ where: { questionId: existing.id } });
      if (validIds.length > 0) {
        await tx.questionTagAssignment.createMany({
          data: validIds.map((tagId) => ({ questionId: existing.id, tagId })),
          skipDuplicates: true,
        });
      }
    });

    const tags = await prisma.questionTagAssignment.findMany({
      where: { questionId: existing.id },
      include: { tag: { select: { id: true, name: true, color: true, courseId: true } } },
    });

    res.json({ tags: tags.map((ta) => ta.tag) });
  })
);

// ============================================
// VERSION HISTORY & RESTORE
// ============================================

router.get(
  '/questions/:questionId/versions',
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsQuestion(req.params.questionId, req.user!.id);
    const versions = await prisma.questionVersion.findMany({
      where: { questionId: existing.id },
      orderBy: { versionNumber: 'desc' },
      include: { changedBy: { select: { id: true, name: true, email: true } } },
    });
    res.json({ versions, currentVersion: existing.currentVersion });
  })
);

router.post(
  '/questions/:questionId/versions/:versionId/restore',
  asyncHandler(async (req, res) => {
    const existing = await assertInstructorOwnsQuestion(req.params.questionId, req.user!.id);
    const isLocked = existing.assessmentQuestions.some((aq) => aq.assessment.isPublished);
    if (isLocked) {
      throw new AppError(
        409,
        'Cannot restore a version on a question locked by a published assessment.',
        'QUESTION_LOCKED'
      );
    }

    const version = await prisma.questionVersion.findFirst({
      where: { id: req.params.versionId, questionId: existing.id },
    });
    if (!version) {
      throw new AppError(404, 'Question version not found', 'NOT_FOUND');
    }

    const restored = await prisma.$transaction(async (tx) => {
      const nextVersion = existing.currentVersion + 1;
      await tx.question.update({
        where: { id: existing.id },
        data: {
          prompt: version.prompt,
          normalizedPrompt: normalizeText(version.prompt),
          options: version.options as Prisma.InputJsonValue,
          correctIndex: version.correctIndex,
          explanation: version.explanation,
          difficulty: version.difficulty,
          currentVersion: nextVersion,
        },
      });

      await tx.questionVersion.create({
        data: {
          questionId: existing.id,
          versionNumber: nextVersion,
          prompt: version.prompt,
          options: version.options as Prisma.InputJsonValue,
          correctIndex: version.correctIndex,
          explanation: version.explanation,
          difficulty: version.difficulty,
          changedById: req.user!.id,
          changeNote: `Restored from v${version.versionNumber}`,
        },
      });

      return tx.question.findUniqueOrThrow({
        where: { id: existing.id },
        include: {
          topic: {
            select: { id: true, title: true, course: { select: { id: true, code: true, title: true } } },
          },
          tagAssignments: {
            include: { tag: { select: { id: true, name: true, color: true, courseId: true } } },
          },
          versions: {
            orderBy: { versionNumber: 'desc' },
            include: { changedBy: { select: { id: true, name: true, email: true } } },
          },
          assessmentQuestions: {
            select: { assessment: { select: { id: true, title: true, isPublished: true } } },
          },
        },
      });
    });

    res.json({
      question: serializeQuestion(restored),
      versions: restored.versions,
      message: `Restored version v${version.versionNumber} as new version v${restored.currentVersion}.`,
    });
  })
);

// ============================================
// QUESTION REUSE (BULK ADD TO DRAFT ASSESSMENT)
// ============================================

const reuseSchema = z.object({
  assessmentId: z.string().trim().min(1, 'Select a target assessment'),
  questionIds: z.array(z.string().trim().min(1)).min(1, 'Select at least one question').max(100),
  marks: z.coerce.number().positive('Marks must be greater than 0').max(1000).default(1),
});

router.post(
  '/reuse',
  validateBody(reuseSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof reuseSchema>;
    const assessment = await prisma.assessment.findUnique({
      where: { id: body.assessmentId },
      include: {
        course: true,
        questions: { select: { questionId: true, orderIndex: true } },
      },
    });
    if (!assessment) throw new AppError(404, 'Assessment not found', 'NOT_FOUND');
    if (assessment.course.instructorId !== req.user!.id) {
      throw new AppError(403, 'You do not have access to this assessment', 'FORBIDDEN');
    }
    if (assessment.isPublished) {
      throw new AppError(409, 'Cannot add questions to a published assessment', 'ASSESSMENT_LOCKED');
    }

    const uniqueIds = [...new Set(body.questionIds)];
    const questions = await prisma.question.findMany({
      where: { id: { in: uniqueIds } },
      include: { topic: { select: { courseId: true } } },
    });

    if (questions.length !== uniqueIds.length) {
      throw new AppError(404, 'One or more selected questions were not found', 'NOT_FOUND');
    }
    const crossCourse = questions.find((q) => q.topic.courseId !== assessment.courseId);
    if (crossCourse) {
      throw new AppError(
        400,
        'All reused questions must belong to the same course as the target assessment.',
        'CROSS_COURSE_FORBIDDEN'
      );
    }
    const unapproved = questions.find((q) => q.status !== 'APPROVED');
    if (unapproved) {
      throw new AppError(400, 'Only APPROVED questions can be added to assessments.', 'QUESTION_NOT_APPROVED');
    }

    const existingSet = new Set(assessment.questions.map((aq) => aq.questionId));
    const toAdd = uniqueIds.filter((id) => !existingSet.has(id));
    const skippedCount = uniqueIds.length - toAdd.length;

    await prisma.$transaction(async (tx) => {
      let nextOrder = assessment.questions.length;
      for (const questionId of toAdd) {
        await attachQuestionWithSnapshotTx(tx, {
          assessmentId: assessment.id,
          courseId: assessment.courseId,
          questionId,
          marks: body.marks,
          orderIndex: nextOrder,
          actorId: req.user!.id,
        });
        nextOrder += 1;
      }
    }, { maxWait: 10000, timeout: 30000 });

    res.status(201).json({
      assessmentId: assessment.id,
      addedCount: toAdd.length,
      skippedDuplicates: skippedCount,
      message:
        skippedCount > 0
          ? `Added ${toAdd.length} question(s); skipped ${skippedCount} already in assessment.`
          : `Added ${toAdd.length} question(s) to "${assessment.title}".`,
    });
  })
);

// ============================================
// RANDOM QUESTION SELECTION
// ============================================

const randomSelectSchema = z.object({
  courseId: z.string().trim().min(1, 'courseId is required'),
  topicIds: z.array(z.string().trim().min(1)).optional().default([]),
  tagIds: z.array(z.string().trim().min(1)).optional().default([]),
  questionType: z.string().trim().optional().default('MCQ'),
  count: z.coerce.number().int().min(1).max(100).optional(),
  difficultyDistribution: z
    .object({
      EASY: z.coerce.number().int().min(0).max(100).default(0),
      MEDIUM: z.coerce.number().int().min(0).max(100).default(0),
      HARD: z.coerce.number().int().min(0).max(100).default(0),
    })
    .optional(),
  assessmentId: z.string().trim().optional(),
  commitToAssessment: z.boolean().optional().default(false),
  marks: z.coerce.number().positive().max(1000).default(1),
});

router.post(
  '/random-select',
  validateBody(randomSelectSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof randomSelectSchema>;
    await assertInstructorOwnsCourse(body.courseId, req.user!.id);

    let excludeIds: string[] = [];
    let targetAssessment: { id: string; title: string; orderStart: number } | null = null;

    if (body.assessmentId) {
      const assessment = await prisma.assessment.findUnique({
        where: { id: body.assessmentId },
        include: {
          course: true,
          questions: { select: { questionId: true } },
        },
      });
      if (!assessment) throw new AppError(404, 'Target assessment not found', 'NOT_FOUND');
      if (assessment.course.instructorId !== req.user!.id) {
        throw new AppError(403, 'You do not have access to this assessment', 'FORBIDDEN');
      }
      if (assessment.courseId !== body.courseId) {
        throw new AppError(400, 'Target assessment does not belong to the selected course', 'CROSS_COURSE_FORBIDDEN');
      }
      if (body.commitToAssessment && assessment.isPublished) {
        throw new AppError(409, 'Cannot modify a published assessment', 'ASSESSMENT_LOCKED');
      }
      excludeIds = assessment.questions.map((q) => q.questionId);
      targetAssessment = {
        id: assessment.id,
        title: assessment.title,
        orderStart: assessment.questions.length,
      };
    }

    const andFilters: Prisma.QuestionWhereInput[] = [
      { status: 'APPROVED' },
      { questionType: body.questionType.toUpperCase() },
      {
        topic: {
          courseId: body.courseId,
          ...(body.topicIds.length > 0 ? { id: { in: body.topicIds } } : {}),
        },
      },
    ];
    if (excludeIds.length > 0) {
      andFilters.push({ id: { notIn: excludeIds } });
    }
    for (const tagId of body.tagIds) {
      andFilters.push({ tagAssignments: { some: { tagId } } });
    }

    const pool = await prisma.question.findMany({
      where: { AND: andFilters },
      include: {
        topic: {
          select: { id: true, title: true, course: { select: { id: true, code: true, title: true } } },
        },
        tagAssignments: {
          include: { tag: { select: { id: true, name: true, color: true, courseId: true } } },
        },
      },
    });

    const dist = body.difficultyDistribution;
    const distTotal = dist ? dist.EASY + dist.MEDIUM + dist.HARD : 0;

    let selected: typeof pool = [];

    if (dist && distTotal > 0) {
      const byDiff: Record<Difficulty, typeof pool> = {
        EASY: shuffleArray(pool.filter((q) => q.difficulty === 'EASY')),
        MEDIUM: shuffleArray(pool.filter((q) => q.difficulty === 'MEDIUM')),
        HARD: shuffleArray(pool.filter((q) => q.difficulty === 'HARD')),
      };

      const shortfalls: string[] = [];
      for (const diff of ['EASY', 'MEDIUM', 'HARD'] as Difficulty[]) {
        const needed = dist[diff];
        if (needed > byDiff[diff].length) {
          shortfalls.push(`${diff}: need ${needed}, available ${byDiff[diff].length}`);
        }
      }
      if (shortfalls.length > 0) {
        throw new AppError(
          400,
          `Insufficient approved questions matching filters (${shortfalls.join('; ')}).`,
          'INSUFFICIENT_QUESTIONS',
          { shortfalls, available: { EASY: byDiff.EASY.length, MEDIUM: byDiff.MEDIUM.length, HARD: byDiff.HARD.length } }
        );
      }

      selected = [
        ...byDiff.EASY.slice(0, dist.EASY),
        ...byDiff.MEDIUM.slice(0, dist.MEDIUM),
        ...byDiff.HARD.slice(0, dist.HARD),
      ];
    } else {
      const needed = body.count ?? 5;
      if (pool.length < needed) {
        throw new AppError(
          400,
          `Insufficient approved questions matching filters: need ${needed}, available ${pool.length}.`,
          'INSUFFICIENT_QUESTIONS',
          { needed, available: pool.length }
        );
      }
      selected = shuffleArray(pool).slice(0, needed);
    }

    if (body.commitToAssessment && targetAssessment) {
      await prisma.$transaction(async (tx) => {
        let idx = targetAssessment!.orderStart;
        for (const q of selected) {
          await attachQuestionWithSnapshotTx(tx, {
            assessmentId: targetAssessment!.id,
            courseId: body.courseId,
            questionId: q.id,
            marks: body.marks,
            orderIndex: idx,
            actorId: req.user!.id,
          });
          idx += 1;
        }
      }, { maxWait: 10000, timeout: 30000 });
    }

    res.json({
      count: selected.length,
      committedToAssessment: Boolean(body.commitToAssessment && targetAssessment),
      assessmentId: targetAssessment?.id ?? null,
      questions: selected.map(serializeQuestion),
    });
  })
);

// ============================================
// BULK CSV IMPORT & EXPORT
// ============================================

const bulkRowSchema = z.object({
  rowNumber: z.number().int().positive().optional().default(1),
  questionText: z.string(),
  optionA: z.string(),
  optionB: z.string(),
  optionC: z.string(),
  optionD: z.string(),
  correctIndex: z.union([z.string(), z.number()]),
  explanation: z.string().optional().default(''),
  difficulty: z.string().optional().default('MEDIUM'),
  topic: z.string(),
  tags: z.string().optional().default(''),
});

const validateImportSchema = z.object({
  courseId: z.string().trim().min(1, 'courseId is required'),
  csvText: z.string().max(1_000_000).optional(),
  rows: z.array(bulkRowSchema).max(500).optional(),
  threshold: z.coerce.number().min(0.3).max(1).default(DEFAULT_SIMILARITY_THRESHOLD),
});

router.post(
  '/import/validate',
  importLimiter,
  validateBody(validateImportSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof validateImportSchema>;
    await assertInstructorOwnsCourse(body.courseId, req.user!.id);

    let rowsToCheck: Array<{
      rowNumber: number;
      questionText: string;
      optionA: string;
      optionB: string;
      optionC: string;
      optionD: string;
      correctIndex: string | number;
      explanation?: string;
      difficulty?: string;
      topic: string;
      tags?: string;
    }> = body.rows ?? [];
    if (body.csvText !== undefined) {
      const parsed = parseCsvRowsToObjects(body.csvText);
      if (parsed.headerError) {
        throw new AppError(400, parsed.headerError, 'INVALID_CSV_HEADERS', {
          expectedHeaders: EXPECTED_CSV_HEADERS,
        });
      }
      if (parsed.rows.length > 500) {
        throw new AppError(400, 'Maximum 500 rows per import batch', 'CSV_TOO_LARGE');
      }
      rowsToCheck = parsed.rows;
    }

    if (rowsToCheck.length === 0) {
      throw new AppError(400, 'No question rows found to validate', 'EMPTY_IMPORT');
    }

    const result = await validateBulkQuestionRows({
      courseId: body.courseId,
      rows: rowsToCheck,
      threshold: body.threshold,
    });

    res.json({
      expectedHeaders: EXPECTED_CSV_HEADERS,
      ...result,
    });
  })
);

const commitImportSchema = z.object({
  courseId: z.string().trim().min(1, 'courseId is required'),
  rows: z.array(bulkRowSchema).min(1, 'No rows selected for import').max(500),
  status: z.enum(['DRAFT', 'APPROVED']).default('DRAFT'),
  skipDuplicates: z.boolean().default(false),
  threshold: z.coerce.number().min(0.3).max(1).default(DEFAULT_SIMILARITY_THRESHOLD),
});

router.post(
  '/import/commit',
  importLimiter,
  validateBody(commitImportSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof commitImportSchema>;
    await assertInstructorOwnsCourse(body.courseId, req.user!.id);

    // Always re-validate on the server — never trust client-supplied validation state.
    const check = await validateBulkQuestionRows({
      courseId: body.courseId,
      rows: body.rows,
      threshold: body.threshold,
    });

    const invalidRows = check.rows.filter((r) => !r.isValid);
    if (invalidRows.length > 0) {
      throw new AppError(
        400,
        `${invalidRows.length} row(s) failed validation. Fix all errors before importing.`,
        'IMPORT_VALIDATION_FAILED',
        { invalidRows }
      );
    }

    const rowsToImport = body.skipDuplicates
      ? check.rows.filter((r) => !r.duplicates.some((d) => d.matchType === 'EXACT'))
      : check.rows;
    const skippedCount = check.rows.length - rowsToImport.length;

    const importedIds = await prisma.$transaction(async (tx) => {
      const existingTags = await tx.questionTag.findMany({
        where: { courseId: body.courseId },
        select: { id: true, normalizedName: true },
      });
      const tagMap = new Map(existingTags.map((t) => [t.normalizedName, t.id]));

      const createdIds: string[] = [];
      for (const r of rowsToImport) {
        const created = await tx.question.create({
          data: {
            topicId: r.resolvedTopicId!,
            createdById: req.user!.id,
            questionType: 'MCQ',
            prompt: r.questionText,
            normalizedPrompt: normalizeText(r.questionText),
            options: r.options,
            correctIndex: r.correctIndex!,
            explanation: r.explanation,
            difficulty: r.difficulty,
            source: 'MANUAL',
            status: body.status,
            currentVersion: 1,
          },
          select: { id: true },
        });

        await tx.questionVersion.create({
          data: {
            questionId: created.id,
            versionNumber: 1,
            prompt: r.questionText,
            options: r.options,
            correctIndex: r.correctIndex!,
            explanation: r.explanation,
            difficulty: r.difficulty,
            changedById: req.user!.id,
            changeNote: 'Bulk CSV import',
          },
        });

        const tagIds: string[] = [];
        for (const tagName of r.tags) {
          const norm = normalizeText(tagName);
          if (!norm) continue;
          let tagId = tagMap.get(norm);
          if (!tagId) {
            const newTag = await tx.questionTag.create({
              data: {
                courseId: body.courseId,
                name: tagName.slice(0, 40),
                normalizedName: norm,
                color: 'indigo',
                createdById: req.user!.id,
              },
              select: { id: true },
            });
            tagId = newTag.id;
            tagMap.set(norm, tagId);
          }
          tagIds.push(tagId);
        }

        if (tagIds.length > 0) {
          await tx.questionTagAssignment.createMany({
            data: tagIds.map((tagId) => ({ questionId: created.id, tagId })),
            skipDuplicates: true,
          });
        }

        createdIds.push(created.id);
      }
      return createdIds;
    }, { maxWait: 10000, timeout: 60000 });

    res.status(201).json({
      importedCount: importedIds.length,
      skippedDuplicates: skippedCount,
      questionIds: importedIds,
      message: `Imported ${importedIds.length} question(s)${skippedCount > 0 ? ` (skipped ${skippedCount} exact duplicate(s))` : ''}.`,
    });
  })
);

router.get(
  '/export',
  asyncHandler(async (req, res) => {
    const { where, courseId } = buildQuestionListWhere(req.query as Record<string, unknown>, req.user!.id);
    if (courseId) {
      await assertInstructorOwnsCourse(courseId, req.user!.id);
    }

    const questions = await prisma.question.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        topic: { select: { title: true, course: { select: { code: true } } } },
        tagAssignments: { include: { tag: { select: { name: true } } } },
      },
      take: 2000,
    });

    const columns = [
      { key: 'questionText', label: 'questionText' },
      { key: 'optionA', label: 'optionA' },
      { key: 'optionB', label: 'optionB' },
      { key: 'optionC', label: 'optionC' },
      { key: 'optionD', label: 'optionD' },
      { key: 'correctIndex', label: 'correctIndex' },
      { key: 'explanation', label: 'explanation' },
      { key: 'difficulty', label: 'difficulty' },
      { key: 'topic', label: 'topic' },
      { key: 'tags', label: 'tags' },
      { key: 'status', label: 'status' },
      { key: 'courseCode', label: 'courseCode' },
    ];

    const rows = questions.map((q) => {
      const opts = Array.isArray(q.options) ? (q.options as string[]) : ['', '', '', ''];
      return {
        questionText: q.prompt,
        optionA: opts[0] ?? '',
        optionB: opts[1] ?? '',
        optionC: opts[2] ?? '',
        optionD: opts[3] ?? '',
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        difficulty: q.difficulty,
        topic: q.topic.title,
        tags: q.tagAssignments.map((ta) => ta.tag.name).join('; '),
        status: q.status,
        courseCode: q.topic.course.code,
      };
    });

    const csv = buildCsv(columns, rows);
    const filename = `question-bank-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(`\uFEFF${csv}`);
  })
);

// ============================================
// QUESTION BANK ANALYTICS
// ============================================

router.get(
  '/analytics',
  asyncHandler(async (req, res) => {
    const courseId = typeof req.query.courseId === 'string' ? req.query.courseId.trim() : '';
    if (courseId) {
      await assertInstructorOwnsCourse(courseId, req.user!.id);
    }

    const scopeWhere: Prisma.QuestionWhereInput = {
      topic: {
        course: {
          instructorId: req.user!.id,
          ...(courseId ? { id: courseId } : {}),
        },
      },
    };

    const questions = await prisma.question.findMany({
      where: scopeWhere,
      include: {
        topic: {
          select: { id: true, title: true, course: { select: { id: true, code: true } } },
        },
      },
    });

    const total = questions.length;
    const approved = questions.filter((q) => q.status === 'APPROVED').length;
    const draft = questions.filter((q) => q.status === 'DRAFT').length;
    const rejected = questions.filter((q) => q.status === 'REJECTED').length;

    const byDifficulty = (['EASY', 'MEDIUM', 'HARD'] as Difficulty[]).map((diff) => ({
      difficulty: diff,
      count: questions.filter((q) => q.difficulty === diff).length,
    }));

    const topicMap = new Map<string, { topicId: string; topicTitle: string; courseCode: string; count: number; approved: number; draft: number }>();
    for (const q of questions) {
      const existing = topicMap.get(q.topicId) ?? {
        topicId: q.topicId,
        topicTitle: q.topic.title,
        courseCode: q.topic.course.code,
        count: 0,
        approved: 0,
        draft: 0,
      };
      existing.count += 1;
      if (q.status === 'APPROVED') existing.approved += 1;
      if (q.status === 'DRAFT') existing.draft += 1;
      topicMap.set(q.topicId, existing);
    }
    const byTopic = [...topicMap.values()].sort((a, b) => b.count - a.count || a.topicTitle.localeCompare(b.topicTitle));

    const mostReused = [...questions]
      .sort((a, b) => b.usageCount - a.usageCount || b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 10)
      .map((q) => ({
        id: q.id,
        prompt: q.prompt,
        courseCode: q.topic.course.code,
        topicTitle: q.topic.title,
        difficulty: q.difficulty,
        status: q.status,
        usageCount: q.usageCount,
      }));

    const awaitingApproval = questions
      .filter((q) => q.status === 'DRAFT')
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, 10)
      .map((q) => ({
        id: q.id,
        prompt: q.prompt,
        courseCode: q.topic.course.code,
        topicTitle: q.topic.title,
        difficulty: q.difficulty,
        source: q.source,
        createdAt: q.createdAt,
      }));

    const totalUsages = questions.reduce((sum, q) => sum + q.usageCount, 0);

    res.json({
      summary: {
        total,
        approved,
        draft,
        rejected,
        awaitingApprovalCount: draft,
        totalUsages,
      },
      byDifficulty,
      byTopic,
      mostReused,
      awaitingApproval,
    });
  })
);

export default router;
