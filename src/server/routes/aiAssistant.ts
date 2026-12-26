import { Difficulty } from '@prisma/client';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { generateRagAssistantReply } from '../lib/ai';
import { asyncHandler } from '../lib/asyncHandler';
import { buildTermVector, cosineTermSimilarity } from '../lib/documents';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { attachQuestionWithSnapshotTx, shuffleArray } from '../lib/questionBank';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();
router.use(requireAuth);

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyGenerator: (req) => req.user?.id || req.ip || 'anon',
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI Assistant rate limit reached (20 messages/min).' },
});

// List student's conversations
router.get(
  '/conversations',
  requireRole('STUDENT'),
  asyncHandler(async (req, res) => {
    const courseId = typeof req.query.courseId === 'string' ? req.query.courseId.trim() : '';
    const conversations = await prisma.chatConversation.findMany({
      where: { studentId: req.user!.id, ...(courseId ? { courseId } : {}) },
      orderBy: { updatedAt: 'desc' },
      include: {
        course: { select: { id: true, code: true, title: true } },
        _count: { select: { messages: true } },
      },
      take: 30,
    });
    res.json({ conversations });
  })
);

router.get(
  '/conversations/:conversationId',
  requireRole('STUDENT'),
  asyncHandler(async (req, res) => {
    const conv = await prisma.chatConversation.findUnique({
      where: { id: req.params.conversationId },
      include: {
        course: { select: { id: true, code: true, title: true } },
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!conv || conv.studentId !== req.user!.id) {
      throw new AppError(404, 'Conversation not found', 'NOT_FOUND');
    }
    res.json({ conversation: conv });
  })
);

const askSchema = z.object({
  courseId: z.string().trim().min(1, 'courseId is required'),
  conversationId: z.string().trim().optional(),
  message: z.string().trim().min(2, 'Enter a question').max(1000),
});

router.post(
  '/ask',
  requireRole('STUDENT'),
  chatLimiter,
  validateBody(askSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof askSchema>;

    // Strict enrollment isolation: students can NEVER query another course's RAG chunks.
    const enrollment = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: req.user!.id, courseId: body.courseId } },
      include: { course: { select: { id: true, code: true, title: true } } },
    });
    if (!enrollment) {
      throw new AppError(403, 'You are not enrolled in this course.', 'FORBIDDEN');
    }

    let conversationId = body.conversationId;
    if (conversationId) {
      const existing = await prisma.chatConversation.findUnique({ where: { id: conversationId } });
      if (!existing || existing.studentId !== req.user!.id || existing.courseId !== body.courseId) {
        throw new AppError(404, 'Conversation not found', 'NOT_FOUND');
      }
    } else {
      const created = await prisma.chatConversation.create({
        data: {
          studentId: req.user!.id,
          courseId: body.courseId,
          title: body.message.slice(0, 60),
        },
      });
      conversationId = created.id;
    }

    // Retrieve course-scoped chunks using hybrid vector + keyword matching
    const queryVec = buildTermVector(body.message);
    const queryTerms = body.message
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);

    // Fetch course-scoped chunks and recent conversation history in parallel
    const [chunks, history] = await Promise.all([
      prisma.documentChunk.findMany({
        where: { courseId: body.courseId, document: { status: 'READY' } },
        select: {
          documentId: true,
          pageNumber: true,
          content: true,
          embedding: true,
          document: { select: { originalName: true } },
        },
        take: 150,
      }),
      prisma.chatMessage.findMany({
        where: { conversationId },
        orderBy: { createdAt: 'desc' },
        select: { role: true, content: true },
        take: 6,
      }),
    ]);

    const ranked = chunks
      .map((ch) => {
        const vecScore = cosineTermSimilarity(queryVec, (ch.embedding as Record<string, number>) || {});
        const lower = ch.content.toLowerCase();
        const kwHits = queryTerms.reduce((acc, term) => (lower.includes(term) ? acc + 1 : acc), 0);
        const kwScore = queryTerms.length > 0 ? kwHits / queryTerms.length : 0;
        const score = Math.round((vecScore * 0.65 + kwScore * 0.35) * 1000) / 1000;
        return {
          documentId: ch.documentId,
          documentName: ch.document.originalName,
          pageNumber: ch.pageNumber,
          content: ch.content,
          score,
        };
      })
      .filter((c) => c.score > 0.05)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    const reply = await generateRagAssistantReply({
      courseTitle: enrollment.course.title,
      question: body.message,
      chunks: ranked,
      history: history.reverse().map((m) => ({ role: m.role, content: m.content })),
    });

    const sources = ranked.map((r) => ({
      documentId: r.documentId,
      documentName: r.documentName,
      pageNumber: r.pageNumber,
      score: r.score,
    }));

    const [, assistantMessage] = await prisma.$transaction([
      prisma.chatMessage.create({
        data: { conversationId, role: 'USER', content: body.message },
      }),
      prisma.chatMessage.create({
        data: { conversationId, role: 'ASSISTANT', content: reply.answer, sources },
      }),
      prisma.chatConversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      }),
    ]);

    res.json({
      conversationId,
      message: assistantMessage,
      sources,
      mode: reply.mode,
    });
  })
);

// ============================================
// AI EXAM PAPER GENERATOR (INSTRUCTOR)
// ============================================

const examPaperSchema = z.object({
  courseId: z.string().trim().min(1),
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().max(1000).optional().default(''),
  instructions: z.string().trim().max(2000).optional().default('Read each question carefully before answering.'),
  durationMinutes: z.coerce.number().int().min(5).max(300).default(60),
  passingMarks: z.coerce.number().min(0).max(10000).default(1),
  totalMarks: z.coerce.number().positive().max(10000).default(10),
  topicIds: z.array(z.string().trim()).optional().default([]),
  difficultyDistribution: z.object({
    EASY: z.coerce.number().int().min(0).max(100).default(2),
    MEDIUM: z.coerce.number().int().min(0).max(100).default(2),
    HARD: z.coerce.number().int().min(0).max(100).default(1),
  }),
  scheduledStartAt: z.string().datetime().optional().nullable(),
  scheduledEndAt: z.string().datetime().optional().nullable(),
  versionsCount: z.coerce.number().int().min(1).max(3).default(1),
});

router.post(
  '/exam-paper',
  requireRole('INSTRUCTOR', 'ADMIN'),
  validateBody(examPaperSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof examPaperSchema>;
    const course = await prisma.course.findUnique({ where: { id: body.courseId } });
    if (!course) throw new AppError(404, 'Course not found', 'NOT_FOUND');
    if (req.user!.role === 'INSTRUCTOR' && course.instructorId !== req.user!.id) {
      throw new AppError(403, 'You do not have access to this course', 'FORBIDDEN');
    }

    const totalNeeded =
      body.difficultyDistribution.EASY +
      body.difficultyDistribution.MEDIUM +
      body.difficultyDistribution.HARD;
    if (totalNeeded <= 0) {
      throw new AppError(400, 'Select at least 1 question across difficulty levels.', 'VALIDATION_ERROR');
    }

    const pool = await prisma.question.findMany({
      where: {
        status: 'APPROVED',
        topic: {
          courseId: course.id,
          ...(body.topicIds.length > 0 ? { id: { in: body.topicIds } } : {}),
        },
      },
      select: { id: true, difficulty: true },
    });

    const byDiff: Record<Difficulty, string[]> = {
      EASY: shuffleArray(pool.filter((q) => q.difficulty === 'EASY').map((q) => q.id)),
      MEDIUM: shuffleArray(pool.filter((q) => q.difficulty === 'MEDIUM').map((q) => q.id)),
      HARD: shuffleArray(pool.filter((q) => q.difficulty === 'HARD').map((q) => q.id)),
    };

    const shortfalls: string[] = [];
    for (const d of ['EASY', 'MEDIUM', 'HARD'] as Difficulty[]) {
      if (body.difficultyDistribution[d] > byDiff[d].length) {
        shortfalls.push(`${d}: need ${body.difficultyDistribution[d]}, available ${byDiff[d].length}`);
      }
    }
    if (shortfalls.length > 0) {
      throw new AppError(
        400,
        `Insufficient approved questions for exam paper (${shortfalls.join('; ')}).`,
        'INSUFFICIENT_QUESTIONS',
        { shortfalls }
      );
    }

    const marksPerQuestion = Math.round((body.totalMarks / totalNeeded) * 100) / 100;
    const baseSelected = [
      ...byDiff.EASY.slice(0, body.difficultyDistribution.EASY),
      ...byDiff.MEDIUM.slice(0, body.difficultyDistribution.MEDIUM),
      ...byDiff.HARD.slice(0, body.difficultyDistribution.HARD),
    ];

    const createdAssessments = await prisma.$transaction(async (tx) => {
      const results = [];
      for (let v = 1; v <= body.versionsCount; v += 1) {
        const orderedIds = v === 1 ? baseSelected : shuffleArray(baseSelected);
        const suffix = body.versionsCount > 1 ? ` (Set ${String.fromCharCode(64 + v)})` : '';
        const ass = await tx.assessment.create({
          data: {
            courseId: course.id,
            title: `${body.title}${suffix}`,
            description: body.description,
            instructions: body.instructions,
            durationMinutes: body.durationMinutes,
            passingMarks: Math.min(body.passingMarks, body.totalMarks),
            scheduledStartAt: body.scheduledStartAt ? new Date(body.scheduledStartAt) : null,
            scheduledEndAt: body.scheduledEndAt ? new Date(body.scheduledEndAt) : null,
            examVersion: v,
            isExamPaper: true,
          },
        });
        for (let i = 0; i < orderedIds.length; i += 1) {
          await attachQuestionWithSnapshotTx(tx, {
            assessmentId: ass.id,
            courseId: course.id,
            questionId: orderedIds[i],
            marks: marksPerQuestion,
            orderIndex: i,
            actorId: req.user!.id,
          });
        }
        results.push(ass);
      }
      return results;
    }, { maxWait: 10000, timeout: 45000 });

    res.status(201).json({
      count: createdAssessments.length,
      assessments: createdAssessments,
      message: `Generated ${createdAssessments.length} structured draft exam paper(s) with immutable snapshots.`,
    });
  })
);

export default router;
