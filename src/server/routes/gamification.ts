import crypto from 'node:crypto';
import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { ensureDefaultAchievements, evaluateAndUnlockAchievements } from '../lib/notifications';
import { generateCertificatePdfBuffer } from '../lib/pdf';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

// Student gamification profile: points, streak, badges, point history
router.get(
  '/me',
  requireRole('STUDENT'),
  asyncHandler(async (req, res) => {
    await ensureDefaultAchievements();
    await evaluateAndUnlockAchievements(req.user!.id);

    const [user, streak, allAchievements, unlocked, transactions, certificates] =
      await Promise.all([
        prisma.user.findUnique({ where: { id: req.user!.id }, select: { points: true } }),
        prisma.learningStreak.findUnique({ where: { studentId: req.user!.id } }),
        prisma.achievement.findMany({ where: { isActive: true }, orderBy: { pointsReward: 'asc' } }),
        prisma.studentAchievement.findMany({
          where: { studentId: req.user!.id },
          include: { achievement: true },
        }),
        prisma.pointTransaction.findMany({
          where: { studentId: req.user!.id },
          orderBy: { createdAt: 'desc' },
          take: 25,
        }),
        prisma.certificate.findMany({
          where: { studentId: req.user!.id },
          orderBy: { issuedAt: 'desc' },
          include: { course: { select: { id: true, code: true, title: true } } },
        }),
      ]);

    const unlockedMap = new Map(unlocked.map((u) => [u.achievementId, u.unlockedAt]));

    res.json({
      points: user?.points ?? 0,
      streak: streak ?? { currentStreak: 0, longestStreak: 0, lastActivityDate: null, weeklyGoalDays: 5 },
      achievements: allAchievements.map((a) => ({
        ...a,
        unlocked: unlockedMap.has(a.id),
        unlockedAt: unlockedMap.get(a.id) ?? null,
      })),
      transactions,
      certificates,
    });
  })
);

// Privacy-safe leaderboard (no emails exposed)
router.get(
  '/leaderboard',
  asyncHandler(async (req, res) => {
    const courseId = typeof req.query.courseId === 'string' ? req.query.courseId.trim() : '';

    const students = await prisma.user.findMany({
      where: {
        role: 'STUDENT',
        isActive: true,
        ...(courseId ? { enrollments: { some: { courseId } } } : {}),
      },
      orderBy: [{ points: 'desc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        points: true,
        learningStreak: { select: { currentStreak: true } },
        _count: { select: { achievements: true } },
      },
      take: 20,
    });

    res.json({
      leaderboard: students.map((s, idx) => ({
        rank: idx + 1,
        studentId: s.id,
        name: s.name,
        points: s.points,
        streak: s.learningStreak?.currentStreak ?? 0,
        badgeCount: s._count.achievements,
        isCurrentUser: s.id === req.user!.id,
      })),
    });
  })
);

// Issue / retrieve course completion certificate (only if enrolled & all published assessments completed!)
router.post(
  '/certificates/courses/:courseId',
  requireRole('STUDENT'),
  asyncHandler(async (req, res) => {
    const { courseId } = req.params;
    const enrollment = await prisma.enrollment.findUnique({
      where: { studentId_courseId: { studentId: req.user!.id, courseId } },
      include: {
        course: {
          include: {
            assessments: { where: { isPublished: true }, select: { id: true } },
          },
        },
      },
    });
    if (!enrollment) throw new AppError(403, 'You are not enrolled in this course', 'FORBIDDEN');

    const existing = await prisma.certificate.findUnique({
      where: { studentId_courseId: { studentId: req.user!.id, courseId } },
      include: { course: { select: { id: true, code: true, title: true } } },
    });
    if (existing) {
      res.json({ certificate: existing });
      return;
    }

    const totalPublished = enrollment.course.assessments.length;
    const completed =
      totalPublished > 0
        ? await prisma.attempt.count({
            where: {
              studentId: req.user!.id,
              assessmentId: { in: enrollment.course.assessments.map((a) => a.id) },
              status: { in: ['SUBMITTED', 'EXPIRED'] },
            },
          })
        : 0;

    const completionPercent =
      totalPublished > 0 ? Math.round((completed / totalPublished) * 100) : 0;

    if (totalPublished === 0 || completionPercent < 100) {
      throw new AppError(
        400,
        `Complete all published assessments in ${enrollment.course.code} to unlock your certificate (${completionPercent}% complete).`,
        'NOT_ELIGIBLE'
      );
    }

    const code = `EDU-${enrollment.course.code}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const certificate = await prisma.certificate.create({
      data: {
        certificateCode: code,
        studentId: req.user!.id,
        courseId,
        title: `${enrollment.course.code}: ${enrollment.course.title}`,
        completionPercent,
      },
      include: { course: { select: { id: true, code: true, title: true } } },
    });

    res.status(201).json({ certificate });
  })
);

router.get(
  '/certificates/:certificateId/pdf',
  asyncHandler(async (req, res) => {
    const cert = await prisma.certificate.findUnique({
      where: { id: req.params.certificateId },
      include: {
        student: { select: { id: true, name: true } },
        course: { select: { code: true, title: true } },
      },
    });
    if (!cert) throw new AppError(404, 'Certificate not found', 'NOT_FOUND');
    if (req.user!.role === 'STUDENT' && cert.studentId !== req.user!.id) {
      throw new AppError(403, 'Access denied', 'FORBIDDEN');
    }

    const buffer = await generateCertificatePdfBuffer({
      studentName: cert.student.name,
      courseCode: cert.course.code,
      courseTitle: cert.course.title,
      certificateCode: cert.certificateCode,
      completionPercent: cert.completionPercent,
      issuedAt: cert.issuedAt,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${cert.certificateCode}.pdf"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  })
);

export default router;
