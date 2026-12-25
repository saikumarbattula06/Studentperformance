import { NotificationType, Prisma } from '@prisma/client';
import { prisma } from './prisma';

const PREF_KEY_MAP: Partial<Record<NotificationType, keyof {
  assessmentReminders: boolean;
  resultNotifications: boolean;
  materialNotifications: boolean;
  studyPlanReminders: boolean;
  announcements: boolean;
}>> = {
  ASSESSMENT_REMINDER: 'assessmentReminders',
  RESULT_RELEASED: 'resultNotifications',
  NEW_MATERIAL: 'materialNotifications',
  STUDY_REMINDER: 'studyPlanReminders',
  ANNOUNCEMENT: 'announcements',
};

export async function createNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  metadata?: Record<string, unknown>;
}) {
  const pref = await prisma.notificationPreference.findUnique({
    where: { userId: params.userId },
  });
  const prefField = PREF_KEY_MAP[params.type];
  if (pref && prefField && pref[prefField] === false) {
    return null;
  }

  return prisma.notification.create({
    data: {
      userId: params.userId,
      type: params.type,
      title: params.title.slice(0, 160),
      message: params.message.slice(0, 1000),
      link: params.link ?? null,
      metadata: params.metadata ? (params.metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
    },
  });
}

export async function notifyCourseStudents(params: {
  courseId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
}) {
  const enrollments = await prisma.enrollment.findMany({
    where: { courseId: params.courseId },
    select: { studentId: true },
  });
  if (enrollments.length === 0) return 0;

  let created = 0;
  for (const enr of enrollments) {
    const n = await createNotification({
      userId: enr.studentId,
      type: params.type,
      title: params.title,
      message: params.message,
      link: params.link,
    });
    if (n) created += 1;
  }
  return created;
}

export const DEFAULT_ACHIEVEMENTS = [
  {
    code: 'FIRST_ASSESSMENT',
    title: 'First Milestone',
    description: 'Submit your first graded assessment.',
    icon: 'trophy',
    category: 'ASSESSMENT',
    pointsReward: 50,
    criteria: { minAttempts: 1 },
  },
  {
    code: 'FIRST_PRACTICE',
    title: 'Practice Starter',
    description: 'Complete your first adaptive practice session.',
    icon: 'zap',
    category: 'PRACTICE',
    pointsReward: 30,
    criteria: { minPracticeSessions: 1 },
  },
  {
    code: 'STREAK_3',
    title: '3-Day Streak',
    description: 'Learn actively for 3 consecutive days.',
    icon: 'flame',
    category: 'STREAK',
    pointsReward: 60,
    criteria: { minStreak: 3 },
  },
  {
    code: 'POINTS_100',
    title: 'Rising Scholar',
    description: 'Earn 100 learning points.',
    icon: 'star',
    category: 'POINTS',
    pointsReward: 25,
    criteria: { minPoints: 100 },
  },
  {
    code: 'STUDY_PLANNER',
    title: 'Goal Setter',
    description: 'Create your first personalized AI study plan.',
    icon: 'calendar',
    category: 'PLANNER',
    pointsReward: 40,
    criteria: { minStudyPlans: 1 },
  },
];

export async function ensureDefaultAchievements() {
  for (const ach of DEFAULT_ACHIEVEMENTS) {
    await prisma.achievement.upsert({
      where: { code: ach.code },
      update: {},
      create: ach,
    });
  }
}

/**
 * Idempotently awards points using a unique eventKey so repeated requests can never farm points.
 * Also updates the student's daily learning streak and checks unlockable achievements.
 */
export async function awardPointsOnce(params: {
  studentId: string;
  eventKey: string;
  points: number;
  reason: string;
  sourceType: string;
  sourceId?: string;
}): Promise<{ awarded: boolean; totalPoints: number; unlocked: string[] }> {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.pointTransaction.findUnique({
        where: { eventKey: params.eventKey },
      });
      if (existing) {
        const u = await tx.user.findUnique({
          where: { id: params.studentId },
          select: { points: true },
        });
        return { awarded: false, totalPoints: u?.points ?? 0 };
      }

      await tx.pointTransaction.create({
        data: {
          studentId: params.studentId,
          eventKey: params.eventKey,
          points: params.points,
          reason: params.reason,
          sourceType: params.sourceType,
          sourceId: params.sourceId ?? null,
        },
      });

      const updatedUser = await tx.user.update({
        where: { id: params.studentId },
        data: { points: { increment: params.points } },
        select: { points: true },
      });

      // Update daily streak
      const todayStr = new Date().toISOString().slice(0, 10);
      const todayDate = new Date(`${todayStr}T00:00:00.000Z`);
      const streak = await tx.learningStreak.findUnique({
        where: { studentId: params.studentId },
      });

      if (!streak) {
        await tx.learningStreak.create({
          data: {
            studentId: params.studentId,
            currentStreak: 1,
            longestStreak: 1,
            lastActivityDate: todayDate,
          },
        });
      } else {
        const lastStr = streak.lastActivityDate?.toISOString().slice(0, 10);
        if (lastStr !== todayStr) {
          const yesterdayStr = new Date(todayDate.getTime() - 86_400_000).toISOString().slice(0, 10);
          const nextStreak = lastStr === yesterdayStr ? streak.currentStreak + 1 : 1;
          await tx.learningStreak.update({
            where: { studentId: params.studentId },
            data: {
              currentStreak: nextStreak,
              longestStreak: Math.max(streak.longestStreak, nextStreak),
              lastActivityDate: todayDate,
            },
          });
        }
      }

      return { awarded: true, totalPoints: updatedUser.points };
    }, { maxWait: 10000, timeout: 20000 });

    const unlocked = await evaluateAndUnlockAchievements(params.studentId);
    return { ...result, unlocked };
  } catch (err) {
    // Unique race on eventKey => idempotently return awarded: false
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const u = await prisma.user.findUnique({
        where: { id: params.studentId },
        select: { points: true },
      });
      return { awarded: false, totalPoints: u?.points ?? 0, unlocked: [] };
    }
    throw err;
  }
}

export async function evaluateAndUnlockAchievements(studentId: string): Promise<string[]> {
  const [achievements, owned, attemptsCount, practiceCount, studyPlansCount, user, streak] =
    await Promise.all([
      prisma.achievement.findMany({ where: { isActive: true } }),
      prisma.studentAchievement.findMany({ where: { studentId }, select: { achievementId: true } }),
      prisma.attempt.count({ where: { studentId, status: { in: ['SUBMITTED', 'EXPIRED'] } } }),
      prisma.practiceSession.count({ where: { studentId, status: 'COMPLETED' } }),
      prisma.studyPlan.count({ where: { studentId } }),
      prisma.user.findUnique({ where: { id: studentId }, select: { points: true } }),
      prisma.learningStreak.findUnique({ where: { studentId } }),
    ]);

  const ownedSet = new Set(owned.map((o) => o.achievementId));
  const unlockedTitles: string[] = [];

  for (const ach of achievements) {
    if (ownedSet.has(ach.id)) continue;
    const c = (ach.criteria || {}) as Record<string, number>;
    let meets = false;
    if (c.minAttempts && attemptsCount >= c.minAttempts) meets = true;
    if (c.minPracticeSessions && practiceCount >= c.minPracticeSessions) meets = true;
    if (c.minStudyPlans && studyPlansCount >= c.minStudyPlans) meets = true;
    if (c.minStreak && (streak?.longestStreak ?? 0) >= c.minStreak) meets = true;
    if (c.minPoints && (user?.points ?? 0) >= c.minPoints) meets = true;

    if (meets) {
      await prisma.studentAchievement.create({
        data: { studentId, achievementId: ach.id },
      }).catch(() => null);
      unlockedTitles.push(ach.title);
      await createNotification({
        userId: studentId,
        type: 'ACHIEVEMENT_UNLOCKED',
        title: `Achievement Unlocked: ${ach.title}`,
        message: `${ach.description} (+${ach.pointsReward} bonus points)`,
        link: '/student/achievements',
      });
    }
  }

  return unlockedTitles;
}
