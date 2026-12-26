import { Difficulty, PracticeMode } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { awardPointsOnce } from '../lib/notifications';
import { prisma } from '../lib/prisma';
import { shuffleArray } from '../lib/questionBank';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();
router.use(requireAuth, requireRole('STUDENT'));

function adjustDifficulty(current: Difficulty, isCorrect: boolean): Difficulty {
  if (isCorrect) {
    if (current === 'EASY') return 'MEDIUM';
    if (current === 'MEDIUM') return 'HARD';
    return 'HARD';
  }
  if (current === 'HARD') return 'MEDIUM';
  if (current === 'MEDIUM') return 'EASY';
  return 'EASY';
}

async function pickNextQuestion(params: {
  courseId: string;
  topicId?: string | null;
  preferredDifficulty: Difficulty;
  excludeIds: string[];
}) {
  const baseWhere = {
    status: 'APPROVED' as const,
    id: { notIn: params.excludeIds },
    topic: {
      courseId: params.courseId,
      ...(params.topicId ? { id: params.topicId } : {}),
    },
  };

  // Try preferred difficulty first, then adjacent levels so sessions never stall.
  const order: Difficulty[] =
    params.preferredDifficulty === 'HARD'
      ? ['HARD', 'MEDIUM', 'EASY']
      : params.preferredDifficulty === 'EASY'
        ? ['EASY', 'MEDIUM', 'HARD']
        : ['MEDIUM', 'EASY', 'HARD'];

  for (const diff of order) {
    const candidates = await prisma.question.findMany({
      where: { ...baseWhere, difficulty: diff },
      select: {
        id: true,
        prompt: true,
        options: true,
        difficulty: true,
        topic: { select: { id: true, title: true } },
      },
      take: 30,
    });
    if (candidates.length > 0) {
      return shuffleArray(candidates)[0];
    }
  }
  return null;
}

// List student's practice history & mastery stats
router.get(
  '/history',
  asyncHandler(async (req, res) => {
    const sessions = await prisma.practiceSession.findMany({
      where: { studentId: req.user!.id },
      orderBy: { startedAt: 'desc' },
      include: {
        course: { select: { id: true, code: true, title: true } },
        topic: { select: { id: true, title: true } },
      },
      take: 30,
    });

    const totalAnswered = sessions.reduce((s, x) => s + x.answeredCount, 0);
    const totalCorrect = sessions.reduce((s, x) => s + x.correctCount, 0);
    const accuracy = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 10000) / 100 : 0;

    res.json({
      summary: {
        totalSessions: sessions.length,
        completedSessions: sessions.filter((s) => s.status === 'COMPLETED').length,
        totalAnswered,
        totalCorrect,
        accuracy,
      },
      sessions,
    });
  })
);

const startPracticeSchema = z.object({
  courseId: z.string().trim().min(1, 'courseId is required'),
  topicId: z.string().trim().optional().nullable(),
  mode: z.enum(['ADAPTIVE', 'TOPIC', 'WEAK_TOPIC']).default('ADAPTIVE'),
  targetQuestions: z.coerce.number().int().min(1).max(20).default(5),
});

router.post(
  '/sessions',
  validateBody(startPracticeSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof startPracticeSchema>;
    const enrollment = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: req.user!.id, courseId: body.courseId } },
    });
    if (!enrollment) throw new AppError(403, 'You are not enrolled in this course', 'FORBIDDEN');

    let targetTopicId = body.topicId || null;
    if (body.mode === 'WEAK_TOPIC' && !targetTopicId) {
      const weakRec = await prisma.recommendation.findFirst({
        where: { studentId: req.user!.id, courseId: body.courseId },
        orderBy: { percentage: 'asc' },
      });
      if (weakRec) targetTopicId = weakRec.topicId;
    }

    // Seed initial difficulty from past practice performance in this course
    const recent = await prisma.practiceSession.findFirst({
      where: { studentId: req.user!.id, courseId: body.courseId, status: 'COMPLETED' },
      orderBy: { completedAt: 'desc' },
    });
    let initialDifficulty: Difficulty = 'MEDIUM';
    if (recent && recent.answeredCount > 0) {
      const pct = (recent.correctCount / recent.answeredCount) * 100;
      initialDifficulty = pct >= 75 ? 'HARD' : pct < 45 ? 'EASY' : 'MEDIUM';
    }

    const firstQuestion = await pickNextQuestion({
      courseId: body.courseId,
      topicId: targetTopicId,
      preferredDifficulty: initialDifficulty,
      excludeIds: [],
    });

    if (!firstQuestion) {
      throw new AppError(400, 'No approved practice questions are available for this selection yet.', 'NO_QUESTIONS');
    }

    const session = await prisma.practiceSession.create({
      data: {
        studentId: req.user!.id,
        courseId: body.courseId,
        topicId: targetTopicId,
        mode: body.mode as PracticeMode,
        currentDifficulty: initialDifficulty,
        targetQuestions: body.targetQuestions,
      },
      include: {
        course: { select: { id: true, code: true, title: true } },
        topic: { select: { id: true, title: true } },
      },
    });

    res.status(201).json({ session, nextQuestion: firstQuestion });
  })
);

router.get(
  '/sessions/:sessionId',
  asyncHandler(async (req, res) => {
    const session = await prisma.practiceSession.findUnique({
      where: { id: req.params.sessionId },
      include: {
        course: { select: { id: true, code: true, title: true } },
        topic: { select: { id: true, title: true } },
        answers: {
          orderBy: { answeredAt: 'asc' },
          include: {
            question: { select: { id: true, prompt: true, options: true, correctIndex: true, explanation: true, difficulty: true } },
          },
        },
      },
    });
    if (!session) throw new AppError(404, 'Practice session not found', 'NOT_FOUND');
    if (session.studentId !== req.user!.id) throw new AppError(403, 'Access denied', 'FORBIDDEN');

    const nextQuestion =
      session.status === 'IN_PROGRESS'
        ? await pickNextQuestion({
            courseId: session.courseId,
            topicId: session.topicId,
            preferredDifficulty: session.currentDifficulty,
            excludeIds: session.answers.map((a) => a.questionId),
          })
        : null;

    res.json({ session, nextQuestion });
  })
);

const answerPracticeSchema = z.object({
  questionId: z.string().trim().min(1),
  selectedIndex: z.coerce.number().int().min(0).max(3),
});

router.post(
  '/sessions/:sessionId/answer',
  validateBody(answerPracticeSchema),
  asyncHandler(async (req, res) => {
    const session = await prisma.practiceSession.findUnique({
      where: { id: req.params.sessionId },
      include: { answers: { select: { questionId: true } } },
    });
    if (!session) throw new AppError(404, 'Practice session not found', 'NOT_FOUND');
    if (session.studentId !== req.user!.id) throw new AppError(403, 'Access denied', 'FORBIDDEN');
    if (session.status !== 'IN_PROGRESS') {
      throw new AppError(409, 'This practice session is already completed.', 'SESSION_CLOSED');
    }

    const { questionId, selectedIndex } = req.body as z.infer<typeof answerPracticeSchema>;
    if (session.answers.some((a) => a.questionId === questionId)) {
      throw new AppError(409, 'Question already answered in this session.', 'DUPLICATE_ANSWER');
    }

    const question = await prisma.question.findFirst({
      where: { id: questionId, status: 'APPROVED', topic: { courseId: session.courseId } },
      select: { id: true, correctIndex: true, explanation: true, difficulty: true },
    });
    if (!question) throw new AppError(404, 'Practice question not found in this course', 'NOT_FOUND');

    const isCorrect = selectedIndex === question.correctIndex;
    const nextDifficulty = adjustDifficulty(session.currentDifficulty, isCorrect);
    const nextAnswered = session.answeredCount + 1;
    const nextCorrect = session.correctCount + (isCorrect ? 1 : 0);

    const excludeIds = [...session.answers.map((a) => a.questionId), questionId];
    const shouldCheckNext = nextAnswered < session.targetQuestions;
    const nextQuestion = shouldCheckNext
      ? await pickNextQuestion({
          courseId: session.courseId,
          topicId: session.topicId,
          preferredDifficulty: nextDifficulty,
          excludeIds,
        })
      : null;

    const isComplete = !nextQuestion;

    const updatedSession = await prisma.$transaction(async (tx) => {
      await tx.practiceAnswer.create({
        data: {
          sessionId: session.id,
          questionId,
          selectedIndex,
          difficultyAtTime: question.difficulty,
          isCorrect,
        },
      });
      return tx.practiceSession.update({
        where: { id: session.id },
        data: {
          answeredCount: nextAnswered,
          correctCount: nextCorrect,
          currentDifficulty: nextDifficulty,
          status: isComplete ? 'COMPLETED' : 'IN_PROGRESS',
          completedAt: isComplete ? new Date() : null,
        },
        include: {
          course: { select: { id: true, code: true, title: true } },
          topic: { select: { id: true, title: true } },
        },
      });
    });

    let pointsAwarded = 0;
    if (isComplete) {
      const reward = await awardPointsOnce({
        studentId: req.user!.id,
        eventKey: `practice:${session.id}`,
        points: 15 + nextCorrect * 5,
        reason: 'Completed adaptive practice session',
        sourceType: 'PRACTICE',
        sourceId: session.id,
      });
      pointsAwarded = reward.awarded ? 15 + nextCorrect * 5 : 0;
    }

    res.json({
      feedback: {
        isCorrect,
        correctIndex: question.correctIndex,
        explanation: question.explanation,
        previousDifficulty: session.currentDifficulty,
        nextDifficulty,
      },
      session: updatedSession,
      nextQuestion,
      pointsAwarded,
    });
  })
);

export default router;
