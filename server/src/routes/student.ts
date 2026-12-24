import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/auth';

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

export default router;
