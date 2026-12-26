import { Router } from 'express';
import { z } from 'zod';
import { generateGroundedStudyPlan } from '../lib/ai';
import { getStudentDashboard } from '../lib/analytics';
import { asyncHandler } from '../lib/asyncHandler';
import { AppError } from '../lib/errors';
import { awardPointsOnce, createNotification } from '../lib/notifications';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();
router.use(requireAuth, requireRole('STUDENT'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const plans = await prisma.studyPlan.findMany({
      where: { studentId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      include: {
        course: { select: { id: true, code: true, title: true } },
        items: {
          orderBy: [{ scheduledDate: 'asc' }, { orderIndex: 'asc' }],
          include: {
            topic: { select: { id: true, title: true } },
            material: { select: { id: true, title: true, type: true, url: true } },
          },
        },
      },
    });

    const enriched = plans.map((p) => {
      const totalItems = p.items.length;
      const completedItems = p.items.filter((i) => i.isCompleted).length;
      const completionRate = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;
      return { ...p, totalItems, completedItems, completionRate };
    });

    res.json({ plans: enriched });
  })
);

const generatePlanSchema = z.object({
  courseId: z.string().trim().optional().nullable(),
  title: z.string().trim().min(3).max(120).optional(),
  goal: z.string().trim().min(3).max(300).default('Strengthen weak topics and improve assessment readiness'),
  weeklyHours: z.coerce.number().min(1).max(40).default(6),
});

router.post(
  '/generate',
  validateBody(generatePlanSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof generatePlanSchema>;
    let courseTitle = 'Enrolled Courses';

    if (body.courseId) {
      const enrollment = await prisma.enrollment.findUnique({
        where: { studentId_courseId: { studentId: req.user!.id, courseId: body.courseId } },
        include: { course: { select: { title: true } } },
      });
      if (!enrollment) throw new AppError(403, 'You are not enrolled in this course', 'FORBIDDEN');
      courseTitle = enrollment.course.title;
    }

    // Ground strictly in released results (no PII ever sent to AI)
    const dashboard = await getStudentDashboard(req.user!.id);
    const filteredTopics = dashboard.topicPerformance
      .filter((t) => (!body.courseId || t.courseId === body.courseId) && t.percentage < 70)
      .slice(0, 6);

    const topicIds = filteredTopics.map((t) => t.topicId);
    const materials = topicIds.length
      ? await prisma.material.findMany({
          where: { topicId: { in: topicIds } },
          select: { id: true, topicId: true, title: true },
        })
      : [];

    const matByTopic = new Map<string, Array<{ id: string; title: string }>>();
    for (const m of materials) {
      const list = matByTopic.get(m.topicId) ?? [];
      list.push({ id: m.id, title: m.title });
      matByTopic.set(m.topicId, list);
    }

    const generated = await generateGroundedStudyPlan({
      courseTitle,
      goal: body.goal,
      weeklyHours: body.weeklyHours,
      weakTopics: filteredTopics.map((t) => ({
        topicId: t.topicId,
        topicTitle: t.topicTitle,
        percentage: t.percentage,
        materialTitles: (matByTopic.get(t.topicId) ?? []).map((m) => m.title),
      })),
    });

    const startDate = new Date();
    const endDate = new Date(startDate.getTime() + 7 * 86_400_000);

    const plan = await prisma.$transaction(async (tx) => {
      const created = await tx.studyPlan.create({
        data: {
          studentId: req.user!.id,
          courseId: body.courseId || null,
          title: body.title || `7-Day Study Plan: ${courseTitle}`,
          goal: body.goal,
          weeklyHours: body.weeklyHours,
          source: generated.source === 'AI' ? 'AI' : 'MANUAL',
          startDate,
          endDate,
          status: 'ACTIVE',
          weakTopics: filteredTopics.map((t) => ({
            topicId: t.topicId,
            topicTitle: t.topicTitle,
            percentage: t.percentage,
          })),
        },
      });

      for (let i = 0; i < generated.items.length; i += 1) {
        const it = generated.items[i];
        const firstMat = it.topicId ? (matByTopic.get(it.topicId) ?? [])[0] : undefined;
        await tx.studyPlanItem.create({
          data: {
            studyPlanId: created.id,
            topicId: it.topicId,
            materialId: firstMat?.id ?? null,
            title: it.title,
            description: it.description,
            scheduledDate: new Date(startDate.getTime() + it.dayOffset * 86_400_000),
            durationMinutes: it.durationMinutes,
            priority: it.priority,
            targetScore: it.targetScore,
            itemType: it.itemType,
            orderIndex: i,
          },
        });
      }

      return tx.studyPlan.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          course: { select: { id: true, code: true, title: true } },
          items: { orderBy: [{ scheduledDate: 'asc' }, { orderIndex: 'asc' }] },
        },
      });
    }, { maxWait: 10000, timeout: 30000 });

    await awardPointsOnce({
      studentId: req.user!.id,
      eventKey: `studyplan:create:${plan.id}`,
      points: 20,
      reason: 'Created a personalized study plan',
      sourceType: 'STUDY_PLAN',
      sourceId: plan.id,
    });

    await createNotification({
      userId: req.user!.id,
      type: 'STUDY_REMINDER',
      title: 'Study Plan Ready',
      message: `Your "${plan.title}" with ${plan.items.length} study task(s) is ready.`,
      link: '/student/study-planner',
    });

    res.status(201).json({ plan, generatorMode: generated.source });
  })
);

router.patch(
  '/items/:itemId/toggle',
  asyncHandler(async (req, res) => {
    const item = await prisma.studyPlanItem.findUnique({
      where: { id: req.params.itemId },
      include: { studyPlan: { select: { studentId: true } } },
    });
    if (!item) throw new AppError(404, 'Study plan item not found', 'NOT_FOUND');
    if (item.studyPlan.studentId !== req.user!.id) {
      throw new AppError(403, 'Access denied', 'FORBIDDEN');
    }

    const nextCompleted = !item.isCompleted;
    const updated = await prisma.studyPlanItem.update({
      where: { id: item.id },
      data: {
        isCompleted: nextCompleted,
        completedAt: nextCompleted ? new Date() : null,
      },
    });

    if (nextCompleted) {
      await awardPointsOnce({
        studentId: req.user!.id,
        eventKey: `studyitem:${item.id}`,
        points: 10,
        reason: `Completed study task: ${item.title}`,
        sourceType: 'STUDY_ITEM',
        sourceId: item.id,
      });
    }

    res.json({ item: updated });
  })
);

router.delete(
  '/:planId',
  asyncHandler(async (req, res) => {
    const plan = await prisma.studyPlan.findUnique({ where: { id: req.params.planId } });
    if (!plan) throw new AppError(404, 'Study plan not found', 'NOT_FOUND');
    if (plan.studentId !== req.user!.id) throw new AppError(403, 'Access denied', 'FORBIDDEN');
    await prisma.studyPlan.delete({ where: { id: plan.id } });
    res.json({ ok: true });
  })
);

export default router;
