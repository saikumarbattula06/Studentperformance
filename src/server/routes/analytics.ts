import { AttemptStatus } from '@prisma/client';
import { Router } from 'express';
import { round2 } from '../lib/analytics';
import { asyncHandler } from '../lib/asyncHandler';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

/**
 * Transparent, explainable at-risk student indicators.
 * NOTE: Indicators are statistical flags for educator support, NOT guaranteed predictions.
 */
router.get(
  '/at-risk',
  requireRole('INSTRUCTOR', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const courseFilter =
      req.user!.role === 'INSTRUCTOR' ? { instructorId: req.user!.id } : {};

    const enrollments = await prisma.enrollment.findMany({
      where: { course: courseFilter },
      include: {
        student: { select: { id: true, name: true, email: true, isActive: true } },
        course: {
          select: {
            id: true,
            code: true,
            title: true,
            assessments: {
              where: { isPublished: true },
              select: { id: true, title: true },
            },
          },
        },
      },
    });

    const attempts = await prisma.attempt.findMany({
      where: {
        status: { in: [AttemptStatus.SUBMITTED, AttemptStatus.EXPIRED] },
        assessment: { course: courseFilter },
      },
      orderBy: { submittedAt: 'asc' },
      select: {
        studentId: true,
        percentage: true,
        passed: true,
        submittedAt: true,
        assessment: { select: { courseId: true } },
      },
    });

    const byKey = new Map<string, typeof attempts>();
    for (const a of attempts) {
      const key = `${a.studentId}::${a.assessment.courseId}`;
      const list = byKey.get(key) ?? [];
      list.push(a);
      byKey.set(key, list);
    }

    const flagged: Array<{
      studentId: string;
      studentName: string;
      studentEmail: string;
      courseId: string;
      courseCode: string;
      courseTitle: string;
      averageScore: number | null;
      completedCount: number;
      publishedCount: number;
      riskLevel: 'HIGH' | 'MODERATE' | 'LOW';
      reasons: string[];
    }> = [];

    for (const enr of enrollments) {
      const key = `${enr.studentId}::${enr.courseId}`;
      const studentAttempts = byKey.get(key) ?? [];
      const publishedCount = enr.course.assessments.length;
      const completedCount = studentAttempts.length;
      const avg =
        completedCount > 0
          ? round2(studentAttempts.reduce((s, x) => s + (x.percentage ?? 0), 0) / completedCount)
          : null;

      const reasons: string[] = [];
      let riskPoints = 0;

      if (avg !== null && avg < 50) {
        riskPoints += 2;
        reasons.push(`Average assessment score is ${avg}% (below 50% threshold).`);
      } else if (avg !== null && avg < 65) {
        riskPoints += 1;
        reasons.push(`Average score is ${avg}% (between 50% and 65%).`);
      }

      if (completedCount >= 2) {
        const prev = studentAttempts[completedCount - 2].percentage ?? 0;
        const latest = studentAttempts[completedCount - 1].percentage ?? 0;
        if (latest + 15 <= prev) {
          riskPoints += 1;
          reasons.push(`Recent score declined from ${prev}% to ${latest}%.`);
        }
      }

      if (publishedCount > 0 && completedCount < publishedCount) {
        const missed = publishedCount - completedCount;
        if (missed >= 1) {
          riskPoints += completedCount === 0 && publishedCount >= 1 ? 1 : 0;
          if (completedCount === 0) {
            reasons.push(`${missed} published assessment(s) not yet attempted.`);
          }
        }
      }

      const riskLevel: 'HIGH' | 'MODERATE' | 'LOW' =
        riskPoints >= 2 ? 'HIGH' : riskPoints === 1 ? 'MODERATE' : 'LOW';

      if (riskLevel !== 'LOW') {
        flagged.push({
          studentId: enr.student.id,
          studentName: enr.student.name,
          studentEmail: enr.student.email,
          courseId: enr.course.id,
          courseCode: enr.course.code,
          courseTitle: enr.course.title,
          averageScore: avg,
          completedCount,
          publishedCount,
          riskLevel,
          reasons,
        });
      }
    }

    flagged.sort((a, b) => {
      const rank = { HIGH: 0, MODERATE: 1, LOW: 2 };
      return rank[a.riskLevel] - rank[b.riskLevel] || (a.averageScore ?? 0) - (b.averageScore ?? 0);
    });

    res.json({
      disclaimer:
        'At-risk indicators are explainable statistical flags based on past scores and completion to help educators prioritize support. They do not guarantee future academic outcomes.',
      summary: {
        totalFlagged: flagged.length,
        highRisk: flagged.filter((f) => f.riskLevel === 'HIGH').length,
        moderateRisk: flagged.filter((f) => f.riskLevel === 'MODERATE').length,
      },
      students: flagged,
    });
  })
);

// Course comparison chart data (Admin: all courses, Instructor: own courses)
router.get(
  '/course-comparison',
  requireRole('INSTRUCTOR', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const courseFilter =
      req.user!.role === 'INSTRUCTOR' ? { instructorId: req.user!.id } : {};

    const courses = await prisma.course.findMany({
      where: courseFilter,
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        title: true,
        _count: { select: { enrollments: true, assessments: true, documents: true } },
        assessments: {
          select: {
            attempts: {
              where: { status: { in: ['SUBMITTED', 'EXPIRED'] } },
              select: { percentage: true, passed: true },
            },
          },
        },
      },
    });

    const data = courses.map((c) => {
      const atts = c.assessments.flatMap((a) => a.attempts);
      const count = atts.length;
      const avg = count > 0 ? round2(atts.reduce((s, x) => s + (x.percentage ?? 0), 0) / count) : 0;
      const passRate = count > 0 ? round2((atts.filter((x) => x.passed).length / count) * 100) : 0;
      const minScore = count > 0 ? round2(Math.min(...atts.map((x) => x.percentage ?? 0))) : 0;
      const maxScore = count > 0 ? round2(Math.max(...atts.map((x) => x.percentage ?? 0))) : 0;
      return {
        courseId: c.id,
        courseCode: c.code,
        courseTitle: c.title,
        enrollments: c._count.enrollments,
        assessments: c._count.assessments,
        documents: c._count.documents,
        attempts: count,
        averageScore: avg,
        passRate,
        minScore,
        maxScore,
      };
    });

    res.json({ courses: data });
  })
);

export default router;
