import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { getStudentDashboard } from '../lib/analytics';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { finalizeAttempt, finalizeIfExpired } from '../lib/grading';
import { awardPointsOnce } from '../lib/notifications';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();
router.use(requireAuth, requireRole('STUDENT'));

// Helper: guarantees the logged-in student is enrolled in the requested course.
export async function assertStudentEnrolled(courseId: string, studentId: string) {
  const enrollment = await prisma.enrollment.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
    include: { course: true },
  });
  if (!enrollment) {
    throw new AppError(403, 'You are not enrolled in this course', 'FORBIDDEN');
  }
  if (!enrollment.course.isActive) {
    throw new AppError(404, 'This course is currently inactive', 'NOT_FOUND');
  }
  return enrollment;
}

router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const dashboard = await getStudentDashboard(req.user!.id);
    res.json(dashboard);
  })
);

router.get(
  '/courses',
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const enrollments = await prisma.enrollment.findMany({
      where: {
        studentId: req.user!.id,
        course: {
          isActive: true,
          ...(search
            ? {
                OR: [
                  { code: { contains: search, mode: 'insensitive' } },
                  { title: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
      },
      orderBy: { enrolledAt: 'desc' },
      include: {
        course: {
          include: {
            instructor: { select: { id: true, name: true, email: true } },
            _count: {
              select: {
                topics: true,
                assessments: { where: { isPublished: true } },
              },
            },
          },
        },
      },
    });

    res.json({
      courses: enrollments.map((e) => ({
        ...e.course,
        enrolledAt: e.enrolledAt,
      })),
    });
  })
);

router.get(
  '/courses/:courseId',
  asyncHandler(async (req, res) => {
    const { courseId } = req.params;
    await assertStudentEnrolled(courseId, req.user!.id);

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: {
        instructor: { select: { id: true, name: true, email: true } },
        topics: {
          orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }],
          include: {
            materials: { orderBy: { createdAt: 'asc' } },
          },
        },
        assessments: {
          where: { isPublished: true },
          orderBy: { createdAt: 'desc' },
          include: {
            _count: { select: { questions: true } },
            attempts: {
              where: { studentId: req.user!.id },
              select: {
                id: true,
                status: true,
                startedAt: true,
                expiresAt: true,
                submittedAt: true,
                score: true,
                totalMarks: true,
                percentage: true,
                passed: true,
              },
            },
          },
        },
      },
    });

    if (!course) throw new AppError(404, 'Course not found', 'NOT_FOUND');

    // Finalize any expired IN_PROGRESS attempts before returning course details.
    for (const a of course.assessments) {
      const att = a.attempts[0];
      if (att && att.status === 'IN_PROGRESS' && Date.now() > att.expiresAt.getTime()) {
        await finalizeIfExpired(att.id);
        const refreshed = await prisma.attempt.findUnique({
          where: { id: att.id },
          select: {
            id: true,
            status: true,
            startedAt: true,
            expiresAt: true,
            submittedAt: true,
            score: true,
            totalMarks: true,
            percentage: true,
            passed: true,
          },
        });
        if (refreshed) a.attempts[0] = refreshed;
      }
    }

    // Never leak score/passed before the instructor releases results.
    const sanitizedAssessments = course.assessments.map((a) => {
      const attempt = a.attempts[0] ?? null;
      return {
        id: a.id,
        title: a.title,
        description: a.description,
        durationMinutes: a.durationMinutes,
        passingMarks: a.passingMarks,
        resultsReleased: a.resultsReleased,
        questionCount: a._count.questions,
        attempt: attempt
          ? {
              id: attempt.id,
              status: attempt.status,
              startedAt: attempt.startedAt,
              expiresAt: attempt.expiresAt,
              submittedAt: attempt.submittedAt,
              ...(a.resultsReleased
                ? {
                    score: attempt.score,
                    totalMarks: attempt.totalMarks,
                    percentage: attempt.percentage,
                    passed: attempt.passed,
                  }
                : {}),
            }
          : null,
      };
    });

    res.json({
      course: {
        id: course.id,
        code: course.code,
        title: course.title,
        description: course.description,
        instructor: course.instructor,
        topics: course.topics,
        assessments: sanitizedAssessments,
      },
    });
  })
);

// ============================================
// ASSESSMENTS & ATTEMPTS
// ============================================

const saveAnswerSchema = z.object({
  questionId: z.string().trim().min(1, 'questionId is required'),
  selectedIndex: z.number().int().min(0).max(3).nullable(),
});

async function buildAttemptPayload(attemptId: string, studentId: string) {
  await finalizeIfExpired(attemptId);

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      assessment: {
        include: {
          course: { select: { id: true, code: true, title: true } },
          questions: {
            orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
            include: {
              question: {
                include: {
                  topic: { select: { id: true, title: true } },
                  aiExplanation: {
                    select: {
                      status: true,
                      correctExplanation: true,
                      incorrectExplanation: true,
                      concepts: true,
                      stepByStep: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      answers: true,
    },
  });

  if (!attempt) throw new AppError(404, 'Attempt not found', 'NOT_FOUND');
  if (attempt.studentId !== studentId) {
    throw new AppError(403, 'You do not have access to this attempt', 'FORBIDDEN');
  }

  const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const canRevealResults =
    attempt.assessment.resultsReleased && attempt.status !== 'IN_PROGRESS';

  return {
    serverNow: new Date().toISOString(),
    attempt: {
      id: attempt.id,
      assessmentId: attempt.assessmentId,
      status: attempt.status,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      submittedAt: attempt.submittedAt,
      ...(canRevealResults
        ? {
            score: attempt.score,
            totalMarks: attempt.totalMarks,
            percentage: attempt.percentage,
            passed: attempt.passed,
          }
        : {}),
    },
    assessment: {
      id: attempt.assessment.id,
      title: attempt.assessment.title,
      description: attempt.assessment.description,
      durationMinutes: attempt.assessment.durationMinutes,
      passingMarks: attempt.assessment.passingMarks,
      resultsReleased: attempt.assessment.resultsReleased,
      course: attempt.assessment.course,
      questionCount: attempt.assessment.questions.length,
    },
    // Never include correctIndex, explanation, isCorrect, or marksAwarded before results release.
    // Prefer immutable assessment-question snapshots so published exams remain consistent.
    questions: attempt.assessment.questions.map((aq) => {
      const saved = answerMap.get(aq.questionId);
      return {
        id: aq.question.id,
        orderIndex: aq.orderIndex,
        marks: aq.marks,
        topic: aq.question.topic,
        prompt: aq.snapshotPrompt ?? aq.question.prompt,
        options: aq.snapshotOptions ?? aq.question.options,
        selectedIndex: saved?.selectedIndex ?? null,
        ...(canRevealResults
          ? {
              correctIndex: aq.snapshotCorrectIndex ?? aq.question.correctIndex,
              explanation: aq.snapshotExplanation ?? aq.question.explanation,
              aiExplanation:
                aq.question.aiExplanation?.status === 'APPROVED'
                  ? {
                      correctExplanation: aq.question.aiExplanation.correctExplanation,
                      incorrectExplanation: aq.question.aiExplanation.incorrectExplanation,
                      concepts: aq.question.aiExplanation.concepts,
                      stepByStep: aq.question.aiExplanation.stepByStep,
                    }
                  : null,
              isCorrect: saved?.isCorrect ?? false,
              marksAwarded: saved?.marksAwarded ?? 0,
            }
          : {}),
      };
    }),
  };
}

router.post(
  '/assessments/:assessmentId/start',
  asyncHandler(async (req, res) => {
    const assessment = await prisma.assessment.findUnique({
      where: { id: req.params.assessmentId },
      select: { id: true, courseId: true, durationMinutes: true, isPublished: true },
    });

    if (!assessment || !assessment.isPublished) {
      throw new AppError(404, 'Assessment not found or not yet published', 'NOT_FOUND');
    }

    await assertStudentEnrolled(assessment.courseId, req.user!.id);

    let attempt = await prisma.attempt.findUnique({
      where: {
        assessmentId_studentId: {
          assessmentId: assessment.id,
          studentId: req.user!.id,
        },
      },
      select: { id: true },
    });

    let createdNew = false;
    if (!attempt) {
      const startedAt = new Date();
      const expiresAt = new Date(startedAt.getTime() + assessment.durationMinutes * 60 * 1000);
      try {
        attempt = await prisma.attempt.create({
          data: {
            assessmentId: assessment.id,
            studentId: req.user!.id,
            status: 'IN_PROGRESS',
            startedAt,
            expiresAt,
          },
          select: { id: true },
        });
        createdNew = true;
      } catch (err) {
        // Concurrent double-click: reuse the attempt created by the winning request.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          attempt = await prisma.attempt.findUnique({
            where: {
              assessmentId_studentId: {
                assessmentId: assessment.id,
                studentId: req.user!.id,
              },
            },
            select: { id: true },
          });
        } else {
          throw err;
        }
      }
    }

    if (!attempt) {
      throw new AppError(500, 'Could not start attempt', 'INTERNAL_ERROR');
    }

    const payload = await buildAttemptPayload(attempt.id, req.user!.id);
    res.status(createdNew ? 201 : 200).json(payload);
  })
);

router.get(
  '/attempts/:attemptId',
  asyncHandler(async (req, res) => {
    const payload = await buildAttemptPayload(req.params.attemptId, req.user!.id);
    res.json(payload);
  })
);

router.put(
  '/attempts/:attemptId/answers',
  validateBody(saveAnswerSchema),
  asyncHandler(async (req, res) => {
    const attempt = await prisma.attempt.findUnique({
      where: { id: req.params.attemptId },
      select: { id: true, studentId: true, assessmentId: true, status: true, expiresAt: true },
    });

    if (!attempt) throw new AppError(404, 'Attempt not found', 'NOT_FOUND');
    if (attempt.studentId !== req.user!.id) {
      throw new AppError(403, 'You do not have access to this attempt', 'FORBIDDEN');
    }

    if (attempt.status !== 'IN_PROGRESS') {
      throw new AppError(409, 'This attempt has already been finalized.', 'ATTEMPT_CLOSED');
    }

    if (Date.now() > attempt.expiresAt.getTime()) {
      await finalizeAttempt(attempt.id, 'EXPIRED');
      throw new AppError(409, 'Time has expired. Your attempt has been finalized.', 'ATTEMPT_EXPIRED');
    }

    const { questionId, selectedIndex } = req.body as z.infer<typeof saveAnswerSchema>;
    const link = await prisma.assessmentQuestion.findUnique({
      where: {
        assessmentId_questionId: {
          assessmentId: attempt.assessmentId,
          questionId,
        },
      },
      select: { id: true },
    });

    if (!link) {
      throw new AppError(400, 'Question does not belong to this assessment', 'INVALID_QUESTION');
    }

    const answer = await prisma.answer.upsert({
      where: { attemptId_questionId: { attemptId: attempt.id, questionId } },
      update: { selectedIndex },
      create: { attemptId: attempt.id, questionId, selectedIndex },
      select: { questionId: true, selectedIndex: true, updatedAt: true },
    });

    res.json({ answer });
  })
);

router.post(
  '/attempts/:attemptId/submit',
  asyncHandler(async (req, res) => {
    const existing = await prisma.attempt.findUnique({
      where: { id: req.params.attemptId },
      select: { id: true, studentId: true, status: true },
    });

    if (!existing) throw new AppError(404, 'Attempt not found', 'NOT_FOUND');
    if (existing.studentId !== req.user!.id) {
      throw new AppError(403, 'You do not have access to this attempt', 'FORBIDDEN');
    }

    const alreadyFinalized = existing.status !== 'IN_PROGRESS';
    if (!alreadyFinalized) {
      await finalizeAttempt(existing.id, 'SUBMITTED');
      await awardPointsOnce({
        studentId: req.user!.id,
        eventKey: `attempt:${existing.id}`,
        points: 30,
        reason: 'Submitted graded assessment',
        sourceType: 'ASSESSMENT',
        sourceId: existing.id,
      }).catch(() => null);
    }

    const payload = await buildAttemptPayload(existing.id, req.user!.id);
    res.json({ ...payload, alreadyFinalized });
  })
);

export default router;
