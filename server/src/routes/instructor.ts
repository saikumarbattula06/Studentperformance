import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/auth';

const router = Router();
router.use(requireAuth, requireRole('INSTRUCTOR'));

// Helper: guarantees the logged-in instructor owns the requested course.
export async function assertInstructorOwnsCourse(courseId: string, instructorId: string) {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) {
    throw new AppError(404, 'Course not found', 'NOT_FOUND');
  }
  if (course.instructorId !== instructorId) {
    throw new AppError(403, 'You do not have access to this course', 'FORBIDDEN');
  }
  return course;
}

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
          select: {
            enrollments: true,
            topics: true,
            assessments: true,
          },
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

export default router;
