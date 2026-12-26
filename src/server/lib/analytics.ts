import { AttemptStatus } from '@prisma/client';
import { finalizeIfExpired } from './grading';
import { prisma } from './prisma';

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface TopicStat {
  topicId: string;
  topicTitle: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  correctCount: number;
  totalAsked: number;
  percentage: number;
  isWeak: boolean;
}

export function buildWeakTopicAdvice(topicTitle: string, percentage: number, hasMaterials: boolean): {
  message: string;
  advice: string;
} {
  const message = `Your score in "${topicTitle}" is ${percentage}%, which is below the 50% threshold.`;
  const advice = hasMaterials
    ? `Review the study materials for "${topicTitle}" below, then practice step-by-step problems focusing on the concepts you missed.`
    : `No study materials are uploaded for "${topicTitle}" yet. Revisit your lecture notes, practice foundational exercises, and ask your instructor for additional examples.`;
  return { message, advice };
}

/**
 * Pure helper to calculate topic-wise stats from finalized attempts.
 * Formula: correct answers / total questions asked in that topic * 100.
 * Unanswered questions count as wrong.
 * Weak strictly means percentage < 50 (exactly 50% is NOT weak).
 */
export function computeTopicStatsFromAttempts(
  attempts: Array<{
    assessment: {
      course: { id: string; code: string; title: string };
      questions: Array<{
        questionId: string;
        question: {
          topic: { id: string; title: string };
        };
      }>;
    };
    answers: Array<{
      questionId: string;
      isCorrect: boolean | null;
    }>;
  }>
): TopicStat[] {
  const buckets = new Map<
    string,
    {
      topicId: string;
      topicTitle: string;
      courseId: string;
      courseCode: string;
      courseTitle: string;
      correctCount: number;
      totalAsked: number;
    }
  >();

  for (const attempt of attempts) {
    const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));
    const course = attempt.assessment.course;

    for (const aq of attempt.assessment.questions) {
      const topic = aq.question.topic;
      let bucket = buckets.get(topic.id);
      if (!bucket) {
        bucket = {
          topicId: topic.id,
          topicTitle: topic.title,
          courseId: course.id,
          courseCode: course.code,
          courseTitle: course.title,
          correctCount: 0,
          totalAsked: 0,
        };
        buckets.set(topic.id, bucket);
      }

      bucket.totalAsked += 1;
      const ans = answerMap.get(aq.questionId);
      if (ans?.isCorrect === true) {
        bucket.correctCount += 1;
      }
    }
  }

  return [...buckets.values()]
    .map((b) => {
      const percentage = b.totalAsked > 0 ? round2((b.correctCount / b.totalAsked) * 100) : 0;
      return {
        ...b,
        percentage,
        isWeak: percentage < 50,
      };
    })
    .sort((a, b) => a.percentage - b.percentage || a.topicTitle.localeCompare(b.topicTitle));
}

export async function getStudentDashboard(studentId: string) {
  // Finalize any expired IN_PROGRESS attempts for this student first.
  const expiredInProgress = await prisma.attempt.findMany({
    where: {
      studentId,
      status: AttemptStatus.IN_PROGRESS,
      expiresAt: { lt: new Date() },
    },
    select: { id: true },
  });
  for (const att of expiredInProgress) {
    await finalizeIfExpired(att.id);
  }

  const enrollments = await prisma.enrollment.findMany({
    where: { studentId, course: { isActive: true } },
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
          assessments: {
            where: { isPublished: true },
            orderBy: { publishedAt: 'desc' },
            include: {
              _count: { select: { questions: true } },
              attempts: {
                where: { studentId },
                include: {
                  answers: {
                    select: { questionId: true, isCorrect: true },
                  },
                },
              },
              questions: {
                select: {
                  questionId: true,
                  question: {
                    select: {
                      topic: { select: { id: true, title: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  const courses = enrollments.map((e) => ({
    id: e.course.id,
    code: e.course.code,
    title: e.course.title,
    description: e.course.description,
    instructor: e.course.instructor,
    enrolledAt: e.enrolledAt,
    topicCount: e.course._count.topics,
    publishedAssessmentCount: e.course._count.assessments,
  }));

  const upcomingAssessments: Array<{
    id: string;
    title: string;
    courseId: string;
    courseCode: string;
    courseTitle: string;
    durationMinutes: number;
    passingMarks: number;
    questionCount: number;
    attemptId: string | null;
    status: 'NOT_STARTED' | 'IN_PROGRESS';
    expiresAt: Date | null;
  }> = [];

  const completedAssessments: Array<{
    id: string;
    title: string;
    courseId: string;
    courseCode: string;
    courseTitle: string;
    durationMinutes: number;
    passingMarks: number;
    questionCount: number;
    attemptId: string;
    status: AttemptStatus;
    submittedAt: Date | null;
    resultsReleased: boolean;
    score?: number | null;
    totalMarks?: number | null;
    percentage?: number | null;
    passed?: boolean | null;
  }> = [];

  const releasedTrend: Array<{
    assessmentId: string;
    title: string;
    courseCode: string;
    submittedAt: Date | null;
    score: number;
    totalMarks: number;
    percentage: number;
    passed: boolean;
  }> = [];

  // CRITICAL: Only finalized attempts whose assessment has resultsReleased === true
  // may ever feed student scores, topic performance, or recommendations.
  const releasedAttemptsForTopics: Array<{
    assessment: {
      course: { id: string; code: string; title: string };
      questions: Array<{
        questionId: string;
        question: { topic: { id: string; title: string } };
      }>;
    };
    answers: Array<{ questionId: string; isCorrect: boolean | null }>;
  }> = [];

  for (const enr of enrollments) {
    const course = enr.course;
    for (const a of course.assessments) {
      const attempt = a.attempts[0] ?? null;
      if (!attempt || attempt.status === AttemptStatus.IN_PROGRESS) {
        upcomingAssessments.push({
          id: a.id,
          title: a.title,
          courseId: course.id,
          courseCode: course.code,
          courseTitle: course.title,
          durationMinutes: a.durationMinutes,
          passingMarks: a.passingMarks,
          questionCount: a._count.questions,
          attemptId: attempt?.id ?? null,
          status: attempt ? 'IN_PROGRESS' : 'NOT_STARTED',
          expiresAt: attempt?.expiresAt ?? null,
        });
        continue;
      }

      const canReveal = a.resultsReleased;
      completedAssessments.push({
        id: a.id,
        title: a.title,
        courseId: course.id,
        courseCode: course.code,
        courseTitle: course.title,
        durationMinutes: a.durationMinutes,
        passingMarks: a.passingMarks,
        questionCount: a._count.questions,
        attemptId: attempt.id,
        status: attempt.status,
        submittedAt: attempt.submittedAt,
        resultsReleased: a.resultsReleased,
        ...(canReveal
          ? {
              score: attempt.score,
              totalMarks: attempt.totalMarks,
              percentage: attempt.percentage,
              passed: attempt.passed,
            }
          : {}),
      });

      if (canReveal) {
        releasedTrend.push({
          assessmentId: a.id,
          title: a.title,
          courseCode: course.code,
          submittedAt: attempt.submittedAt,
          score: attempt.score ?? 0,
          totalMarks: attempt.totalMarks ?? 0,
          percentage: attempt.percentage ?? 0,
          passed: attempt.passed ?? false,
        });

        releasedAttemptsForTopics.push({
          assessment: {
            course: { id: course.id, code: course.code, title: course.title },
            questions: a.questions,
          },
          answers: attempt.answers,
        });
      }
    }
  }

  releasedTrend.sort(
    (a, b) => (a.submittedAt?.getTime() ?? 0) - (b.submittedAt?.getTime() ?? 0)
  );

  const topicPerformance = computeTopicStatsFromAttempts(releasedAttemptsForTopics);
  const weakTopics = topicPerformance.filter((t) => t.isWeak);

  const weakTopicIds = weakTopics.map((t) => t.topicId);
  const materialsByTopic = new Map<
    string,
    Array<{ id: string; title: string; type: string; content: string | null; url: string | null }>
  >();

  if (weakTopicIds.length > 0) {
    const materials = await prisma.material.findMany({
      where: { topicId: { in: weakTopicIds } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, topicId: true, title: true, type: true, content: true, url: true },
    });
    for (const m of materials) {
      const list = materialsByTopic.get(m.topicId) ?? [];
      list.push({ id: m.id, title: m.title, type: m.type, content: m.content, url: m.url });
      materialsByTopic.set(m.topicId, list);
    }
  }

  // Persist recommendations derived strictly from released results.
  const recommendations = [];
  const activeCourseIds = new Set(courses.map((c) => c.id));

  for (const wt of weakTopics) {
    const materials = materialsByTopic.get(wt.topicId) ?? [];
    const { message, advice } = buildWeakTopicAdvice(wt.topicTitle, wt.percentage, materials.length > 0);
    await prisma.recommendation.createMany({
      data: [
        {
          studentId,
          courseId: wt.courseId,
          topicId: wt.topicId,
          percentage: wt.percentage,
          message,
          advice,
        },
      ],
      skipDuplicates: true,
    });
    await prisma.recommendation.update({
      where: { studentId_topicId: { studentId, topicId: wt.topicId } },
      data: {
        courseId: wt.courseId,
        percentage: wt.percentage,
        message,
        advice,
        generatedAt: new Date(),
      },
    });
    recommendations.push({
      topicId: wt.topicId,
      topicTitle: wt.topicTitle,
      courseId: wt.courseId,
      courseCode: wt.courseCode,
      courseTitle: wt.courseTitle,
      correctCount: wt.correctCount,
      totalAsked: wt.totalAsked,
      percentage: wt.percentage,
      message,
      advice,
      materials,
    });
  }

  // Remove stale recommendations for topics that are no longer weak or no longer enrolled.
  if (weakTopicIds.length > 0) {
    await prisma.recommendation.deleteMany({
      where: {
        studentId,
        topicId: { notIn: weakTopicIds },
        courseId: { in: [...activeCourseIds] },
      },
    });
  } else if (activeCourseIds.size > 0) {
    await prisma.recommendation.deleteMany({
      where: { studentId, courseId: { in: [...activeCourseIds] } },
    });
  }

  const totalPublished = upcomingAssessments.length + completedAssessments.length;
  const completedCount = completedAssessments.length;
  const releasedCount = releasedTrend.length;
  const passedCount = releasedTrend.filter((r) => r.passed).length;
  const averagePercentage =
    releasedCount > 0
      ? round2(releasedTrend.reduce((sum, r) => sum + r.percentage, 0) / releasedCount)
      : null;
  const completionRate = totalPublished > 0 ? round2((completedCount / totalPublished) * 100) : 0;

  return {
    summary: {
      enrolledCourses: courses.length,
      upcomingCount: upcomingAssessments.length,
      completedCount,
      totalPublished,
      completionRate,
      releasedCount,
      passedCount,
      averagePercentage,
      weakTopicCount: recommendations.length,
    },
    courses,
    upcomingAssessments,
    completedAssessments,
    releasedTrend,
    topicPerformance,
    recommendations,
  };
}

export async function getInstructorDashboard(instructorId: string) {
  // Finalize any expired IN_PROGRESS attempts in instructor's own courses first.
  const expired = await prisma.attempt.findMany({
    where: {
      status: AttemptStatus.IN_PROGRESS,
      expiresAt: { lt: new Date() },
      assessment: { course: { instructorId } },
    },
    select: { id: true },
  });
  for (const att of expired) {
    await finalizeIfExpired(att.id);
  }

  const courses = await prisma.course.findMany({
    where: { instructorId },
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { enrollments: true, topics: true, assessments: true } },
      assessments: {
        include: {
          questions: {
            select: {
              questionId: true,
              question: {
                select: {
                  topic: { select: { id: true, title: true } },
                },
              },
            },
          },
          attempts: {
            include: {
              student: { select: { id: true, name: true, email: true } },
              answers: { select: { questionId: true, isCorrect: true } },
            },
          },
        },
      },
    },
  });

  const finalizedAttemptsForTopics: Array<{
    assessment: {
      course: { id: string; code: string; title: string };
      questions: Array<{
        questionId: string;
        question: { topic: { id: string; title: string } };
      }>;
    };
    answers: Array<{ questionId: string; isCorrect: boolean | null }>;
  }> = [];

  let totalEnrollments = 0;
  let totalAssessments = 0;
  let totalFinalizedAttempts = 0;
  let inProgressAttempts = 0;
  let totalScoreSum = 0;
  let totalPassed = 0;

  const studentBuckets = new Map<
    string,
    {
      studentId: string;
      name: string;
      email: string;
      courseId: string;
      courseCode: string;
      courseTitle: string;
      attempts: number;
      scoreSum: number;
      passedCount: number;
    }
  >();

  const courseSummaries = courses.map((course) => {
    totalEnrollments += course._count.enrollments;
    totalAssessments += course.assessments.length;

    let courseAttempts = 0;
    let courseInProgress = 0;
    let courseScoreSum = 0;
    let coursePassed = 0;

    for (const assessment of course.assessments) {
      for (const att of assessment.attempts) {
        if (att.status === AttemptStatus.IN_PROGRESS) {
          inProgressAttempts += 1;
          courseInProgress += 1;
          continue;
        }

        const pct = att.percentage ?? 0;
        const passed = att.passed === true;

        totalFinalizedAttempts += 1;
        totalScoreSum += pct;
        if (passed) totalPassed += 1;

        courseAttempts += 1;
        courseScoreSum += pct;
        if (passed) coursePassed += 1;

        finalizedAttemptsForTopics.push({
          assessment: {
            course: { id: course.id, code: course.code, title: course.title },
            questions: assessment.questions,
          },
          answers: att.answers,
        });

        const key = `${att.studentId}::${course.id}`;
        let sb = studentBuckets.get(key);
        if (!sb) {
          sb = {
            studentId: att.student.id,
            name: att.student.name,
            email: att.student.email,
            courseId: course.id,
            courseCode: course.code,
            courseTitle: course.title,
            attempts: 0,
            scoreSum: 0,
            passedCount: 0,
          };
          studentBuckets.set(key, sb);
        }
        sb.attempts += 1;
        sb.scoreSum += pct;
        if (passed) sb.passedCount += 1;
      }
    }

    return {
      id: course.id,
      code: course.code,
      title: course.title,
      isActive: course.isActive,
      enrollmentsCount: course._count.enrollments,
      topicsCount: course._count.topics,
      assessmentsCount: course.assessments.length,
      attemptsCount: courseAttempts,
      inProgressCount: courseInProgress,
      averageScore: courseAttempts > 0 ? round2(courseScoreSum / courseAttempts) : null,
      passRate: courseAttempts > 0 ? round2((coursePassed / courseAttempts) * 100) : null,
    };
  });

  const topicPerformance = computeTopicStatsFromAttempts(finalizedAttemptsForTopics);
  const weakTopics = topicPerformance.filter((t) => t.isWeak);

  const studentPerformance = [...studentBuckets.values()]
    .map((s) => ({
      studentId: s.studentId,
      name: s.name,
      email: s.email,
      courseId: s.courseId,
      courseCode: s.courseCode,
      courseTitle: s.courseTitle,
      attempts: s.attempts,
      averageScore: s.attempts > 0 ? round2(s.scoreSum / s.attempts) : 0,
      passedCount: s.passedCount,
      passRate: s.attempts > 0 ? round2((s.passedCount / s.attempts) * 100) : 0,
    }))
    .sort((a, b) => a.averageScore - b.averageScore || a.name.localeCompare(b.name));

  return {
    summary: {
      totalCourses: courses.length,
      totalEnrollments,
      totalAssessments,
      totalAttempts: totalFinalizedAttempts,
      inProgressAttempts,
      averageScore:
        totalFinalizedAttempts > 0 ? round2(totalScoreSum / totalFinalizedAttempts) : null,
      passRate:
        totalFinalizedAttempts > 0 ? round2((totalPassed / totalFinalizedAttempts) * 100) : null,
      weakTopicCount: weakTopics.length,
    },
    courses: courseSummaries,
    topicPerformance,
    weakTopics,
    studentPerformance,
  };
}

export async function getAdminDashboard() {
  const [
    totalStudents,
    activeStudents,
    totalInstructors,
    activeInstructors,
    totalCourses,
    activeCourses,
    totalAssessments,
    publishedAssessments,
    resultsReleasedAssessments,
    totalEnrollments,
    finalizedAttempts,
  ] = await prisma.$transaction([
    prisma.user.count({ where: { role: 'STUDENT' } }),
    prisma.user.count({ where: { role: 'STUDENT', isActive: true } }),
    prisma.user.count({ where: { role: 'INSTRUCTOR' } }),
    prisma.user.count({ where: { role: 'INSTRUCTOR', isActive: true } }),
    prisma.course.count(),
    prisma.course.count({ where: { isActive: true } }),
    prisma.assessment.count(),
    prisma.assessment.count({ where: { isPublished: true } }),
    prisma.assessment.count({ where: { resultsReleased: true } }),
    prisma.enrollment.count(),
    prisma.attempt.count({ where: { status: { in: [AttemptStatus.SUBMITTED, AttemptStatus.EXPIRED] } } }),
  ]);

  return {
    summary: {
      totalStudents,
      activeStudents,
      totalInstructors,
      activeInstructors,
      totalCourses,
      activeCourses,
      totalAssessments,
      publishedAssessments,
      resultsReleasedAssessments,
      totalEnrollments,
      finalizedAttempts,
    },
  };
}
