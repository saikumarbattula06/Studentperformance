import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { notifyCourseStudents } from '../lib/notifications';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: req.user!.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.notification.count({
        where: { userId: req.user!.id, isRead: false },
      }),
    ]);
    res.json({ notifications, unreadCount });
  })
);

router.get(
  '/unread-count',
  asyncHandler(async (req, res) => {
    const unreadCount = await prisma.notification.count({
      where: { userId: req.user!.id, isRead: false },
    });
    res.json({ unreadCount });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const n = await prisma.notification.findUnique({ where: { id: req.params.id } });
    if (!n || n.userId !== req.user!.id) {
      throw new AppError(404, 'Notification not found', 'NOT_FOUND');
    }
    const updated = await prisma.notification.update({
      where: { id: n.id },
      data: { isRead: true, readAt: new Date() },
    });
    res.json({ notification: updated });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    await prisma.notification.updateMany({
      where: { userId: req.user!.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    res.json({ ok: true });
  })
);

async function getOrCreatePreferences(userId: string) {
  await prisma.notificationPreference.createMany({
    data: [{ userId }],
    skipDuplicates: true,
  });
  return prisma.notificationPreference.findUniqueOrThrow({
    where: { userId },
  });
}

router.get(
  '/preferences',
  asyncHandler(async (req, res) => {
    const pref = await getOrCreatePreferences(req.user!.id);
    res.json({ preferences: pref });
  })
);

const prefSchema = z.object({
  emailEnabled: z.boolean().optional(),
  assessmentReminders: z.boolean().optional(),
  resultNotifications: z.boolean().optional(),
  materialNotifications: z.boolean().optional(),
  studyPlanReminders: z.boolean().optional(),
  announcements: z.boolean().optional(),
});

router.patch(
  '/preferences',
  validateBody(prefSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof prefSchema>;
    await prisma.notificationPreference.createMany({
      data: [{ userId: req.user!.id }],
      skipDuplicates: true,
    });
    const pref = await prisma.notificationPreference.update({
      where: { userId: req.user!.id },
      data: body,
    });
    res.json({ preferences: pref });
  })
);

// Announcements
router.get(
  '/announcements',
  asyncHandler(async (req, res) => {
    let where = {};
    if (req.user!.role === 'STUDENT') {
      where = {
        OR: [
          { courseId: null },
          { course: { enrollments: { some: { studentId: req.user!.id } } } },
        ],
      };
    } else if (req.user!.role === 'INSTRUCTOR') {
      where = {
        OR: [
          { courseId: null },
          { course: { instructorId: req.user!.id } },
        ],
      };
    }

    const announcements = await prisma.announcement.findMany({
      where,
      orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
      include: {
        author: { select: { id: true, name: true, role: true } },
        course: { select: { id: true, code: true, title: true } },
      },
      take: 40,
    });

    res.json({ announcements });
  })
);

const createAnnouncementSchema = z.object({
  courseId: z.string().trim().optional().nullable(),
  title: z.string().trim().min(3).max(150),
  content: z.string().trim().min(5).max(3000),
  isPinned: z.boolean().optional().default(false),
});

router.post(
  '/announcements',
  requireRole('ADMIN', 'INSTRUCTOR'),
  validateBody(createAnnouncementSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof createAnnouncementSchema>;
    let courseCode = 'Platform';

    if (req.user!.role === 'INSTRUCTOR') {
      if (!body.courseId) {
        throw new AppError(400, 'Instructors must select a course for announcements.', 'COURSE_REQUIRED');
      }
      const course = await prisma.course.findUnique({ where: { id: body.courseId } });
      if (!course || course.instructorId !== req.user!.id) {
        throw new AppError(403, 'You do not have access to this course', 'FORBIDDEN');
      }
      courseCode = course.code;
    } else if (body.courseId) {
      const course = await prisma.course.findUnique({ where: { id: body.courseId } });
      if (!course) throw new AppError(404, 'Course not found', 'NOT_FOUND');
      courseCode = course.code;
    }

    const announcement = await prisma.announcement.create({
      data: {
        courseId: body.courseId || null,
        authorId: req.user!.id,
        title: body.title,
        content: body.content,
        isPinned: body.isPinned,
      },
      include: {
        author: { select: { id: true, name: true, role: true } },
        course: { select: { id: true, code: true, title: true } },
      },
    });

    if (body.courseId) {
      await notifyCourseStudents({
        courseId: body.courseId,
        type: 'ANNOUNCEMENT',
        title: `[${courseCode}] ${body.title}`,
        message: body.content.slice(0, 240),
        link: '/student/notifications',
      });
    } else {
      const activeUsers = await prisma.user.findMany({
        where: { isActive: true, id: { not: req.user!.id } },
        select: { id: true },
        take: 200,
      });
      await prisma.notification.createMany({
        data: activeUsers.map((u) => ({
          userId: u.id,
          type: 'ANNOUNCEMENT',
          title: `[Announcement] ${body.title}`,
          message: body.content.slice(0, 240),
          link: '/student/notifications',
        })),
      });
    }

    res.status(201).json({ announcement });
  })
);

export default router;
