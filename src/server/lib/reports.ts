import { AttemptStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { computeTopicStatsFromAttempts, round2 } from './analytics';
import { AppError } from './errors';
import { prisma } from './prisma';

export const REPORT_TYPES = ['courses', 'students', 'assessments', 'topics'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
  .optional()
  .or(z.literal(''));

export const reportQuerySchema = z.object({
  type: z.enum(REPORT_TYPES).default('courses'),
  courseId: z.string().trim().optional().default(''),
  studentId: z.string().trim().optional().default(''),
  dateFrom: dateOnlySchema,
  dateTo: dateOnlySchema,
});

export type ReportFilters = z.infer<typeof reportQuerySchema>;

export interface ReportColumn {
  key: string;
  label: string;
}

export interface ReportSummaryMetric {
  label: string;
  value: string | number;
}

export interface ReportResult {
  type: ReportType;
  title: string;
  generatedAt: string;
  filters: {
    courseId: string;
    studentId: string;
    dateFrom: string;
    dateTo: string;
  };
  availableCourses: Array<{ id: string; code: string; title: string }>;
  availableStudents: Array<{ id: string; name: string; email: string }>;
  summary: ReportSummaryMetric[];
  columns: ReportColumn[];
  rows: Array<Record<string, string | number | boolean | null>>;
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) and formats an RFC-4180 CSV cell.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(columns: ReportColumn[], rows: Array<Record<string, unknown>>): string {
  const header = columns.map((c) => escapeCsvCell(c.label)).join(',');
  const body = rows.map((row) =>
    columns.map((c) => escapeCsvCell(row[c.key])).join(',')
  );
  return [header, ...body].join('\r\n');
}

export function sanitizeCsvFilename(prefix: string, type: ReportType): string {
  const datePart = new Date().toISOString().slice(0, 10);
  const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'report';
  return `${safePrefix}-${type}-${datePart}.csv`;
}

function parseDateRange(dateFrom?: string, dateTo?: string): { gte?: Date; lte?: Date } | undefined {
  const range: { gte?: Date; lte?: Date } = {};
  if (dateFrom) {
    const start = new Date(`${dateFrom}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime())) {
      throw new AppError(400, 'Invalid dateFrom value', 'VALIDATION_ERROR');
    }
    range.gte = start;
  }
  if (dateTo) {
    const end = new Date(`${dateTo}T23:59:59.999Z`);
    if (Number.isNaN(end.getTime())) {
      throw new AppError(400, 'Invalid dateTo value', 'VALIDATION_ERROR');
    }
    range.lte = end;
  }
  if (range.gte && range.lte && range.gte.getTime() > range.lte.getTime()) {
    throw new AppError(400, 'dateFrom cannot be after dateTo', 'VALIDATION_ERROR');
  }
  return range.gte || range.lte ? range : undefined;
}

interface BuildReportOptions {
  filters: ReportFilters;
  instructorId?: string;
}

export async function generateReport({ filters, instructorId }: BuildReportOptions): Promise<ReportResult> {
  const courseScope: Prisma.CourseWhereInput = instructorId ? { instructorId } : {};

  // Verify instructor course ownership before leaking or returning empty data.
  if (filters.courseId && instructorId) {
    const targetCourse = await prisma.course.findUnique({
      where: { id: filters.courseId },
      select: { id: true, instructorId: true },
    });
    if (!targetCourse) {
      throw new AppError(404, 'Course not found', 'NOT_FOUND');
    }
    if (targetCourse.instructorId !== instructorId) {
      throw new AppError(403, 'You do not have access to reports for this course', 'FORBIDDEN');
    }
  }

  const courseWhere: Prisma.CourseWhereInput = {
    ...courseScope,
    ...(filters.courseId ? { id: filters.courseId } : {}),
  };

  const submittedAtRange = parseDateRange(filters.dateFrom, filters.dateTo);

  const [availableCourses, availableStudents] = await Promise.all([
    prisma.course.findMany({
      where: courseScope,
      orderBy: { code: 'asc' },
      select: { id: true, code: true, title: true },
    }),
    instructorId
      ? prisma.user.findMany({
          where: {
            role: 'STUDENT',
            enrollments: { some: { course: { instructorId } } },
          },
          orderBy: { name: 'asc' },
          select: { id: true, name: true, email: true },
        })
      : prisma.user.findMany({
          where: { role: 'STUDENT' },
          orderBy: { name: 'asc' },
          select: { id: true, name: true, email: true },
        }),
  ]);

  const baseMeta = {
    type: filters.type,
    generatedAt: new Date().toISOString(),
    filters: {
      courseId: filters.courseId || '',
      studentId: filters.studentId || '',
      dateFrom: filters.dateFrom || '',
      dateTo: filters.dateTo || '',
    },
    availableCourses,
    availableStudents,
  };

  const finalizedAttemptFilter: Prisma.AttemptWhereInput = {
    status: { in: [AttemptStatus.SUBMITTED, AttemptStatus.EXPIRED] },
    ...(filters.studentId ? { studentId: filters.studentId } : {}),
    ...(submittedAtRange ? { submittedAt: submittedAtRange } : {}),
  };

  if (filters.type === 'courses') {
    const courses = await prisma.course.findMany({
      where: courseWhere,
      orderBy: { code: 'asc' },
      include: {
        instructor: { select: { name: true, email: true } },
        _count: {
          select: {
            enrollments: true,
            topics: true,
            assessments: true,
          },
        },
        assessments: {
          select: {
            isPublished: true,
            attempts: {
              where: finalizedAttemptFilter,
              select: { percentage: true, passed: true },
            },
          },
        },
      },
    });

    const columns: ReportColumn[] = [
      { key: 'courseCode', label: 'Course Code' },
      { key: 'courseTitle', label: 'Course Title' },
      { key: 'instructorName', label: 'Instructor' },
      { key: 'status', label: 'Status' },
      { key: 'enrollments', label: 'Enrollments' },
      { key: 'topics', label: 'Topics' },
      { key: 'assessments', label: 'Assessments' },
      { key: 'publishedAssessments', label: 'Published' },
      { key: 'finalizedAttempts', label: 'Finalized Attempts' },
      { key: 'averageScore', label: 'Avg Score (%)' },
      { key: 'passRate', label: 'Pass Rate (%)' },
    ];

    let totalAttempts = 0;
    let totalScoreSum = 0;
    let totalPassed = 0;
    let totalEnrollments = 0;

    const rows = courses.map((c) => {
      const publishedAssessments = c.assessments.filter((a) => a.isPublished).length;
      const attempts = c.assessments.flatMap((a) => a.attempts);
      const attemptCount = attempts.length;
      const scoreSum = attempts.reduce((sum, a) => sum + (a.percentage ?? 0), 0);
      const passedCount = attempts.filter((a) => a.passed === true).length;

      totalEnrollments += c._count.enrollments;
      totalAttempts += attemptCount;
      totalScoreSum += scoreSum;
      totalPassed += passedCount;

      return {
        courseCode: c.code,
        courseTitle: c.title,
        instructorName: c.instructor?.name ?? 'Unassigned',
        status: c.isActive ? 'Active' : 'Inactive',
        enrollments: c._count.enrollments,
        topics: c._count.topics,
        assessments: c._count.assessments,
        publishedAssessments,
        finalizedAttempts: attemptCount,
        averageScore: attemptCount > 0 ? round2(scoreSum / attemptCount) : null,
        passRate: attemptCount > 0 ? round2((passedCount / attemptCount) * 100) : null,
      };
    });

    return {
      ...baseMeta,
      title: 'Course Performance Report',
      summary: [
        { label: 'Courses', value: rows.length },
        { label: 'Enrollments', value: totalEnrollments },
        { label: 'Finalized Attempts', value: totalAttempts },
        { label: 'Overall Avg Score', value: totalAttempts > 0 ? `${round2(totalScoreSum / totalAttempts)}%` : '—' },
        { label: 'Overall Pass Rate', value: totalAttempts > 0 ? `${round2((totalPassed / totalAttempts) * 100)}%` : '—' },
      ],
      columns,
      rows,
    };
  }

  if (filters.type === 'students') {
    const attempts = await prisma.attempt.findMany({
      where: {
        ...finalizedAttemptFilter,
        assessment: { course: courseWhere },
      },
      include: {
        student: { select: { id: true, name: true, email: true } },
        assessment: {
          include: {
            course: { select: { id: true, code: true, title: true } },
          },
        },
      },
      orderBy: { submittedAt: 'desc' },
    });

    const buckets = new Map<
      string,
      {
        studentName: string;
        studentEmail: string;
        courseCode: string;
        courseTitle: string;
        attempts: number;
        scoreSum: number;
        passedCount: number;
      }
    >();

    for (const att of attempts) {
      const key = `${att.studentId}::${att.assessment.courseId}`;
      let b = buckets.get(key);
      if (!b) {
        b = {
          studentName: att.student.name,
          studentEmail: att.student.email,
          courseCode: att.assessment.course.code,
          courseTitle: att.assessment.course.title,
          attempts: 0,
          scoreSum: 0,
          passedCount: 0,
        };
        buckets.set(key, b);
      }
      b.attempts += 1;
      b.scoreSum += att.percentage ?? 0;
      if (att.passed === true) b.passedCount += 1;
    }

    const columns: ReportColumn[] = [
      { key: 'studentName', label: 'Student Name' },
      { key: 'studentEmail', label: 'Email' },
      { key: 'courseCode', label: 'Course Code' },
      { key: 'courseTitle', label: 'Course Title' },
      { key: 'attempts', label: 'Attempts' },
      { key: 'averageScore', label: 'Avg Score (%)' },
      { key: 'passedCount', label: 'Passed' },
      { key: 'passRate', label: 'Pass Rate (%)' },
      { key: 'riskLevel', label: 'Standing' },
    ];

    const rows = [...buckets.values()]
      .map((b) => {
        const averageScore = b.attempts > 0 ? round2(b.scoreSum / b.attempts) : 0;
        const passRate = b.attempts > 0 ? round2((b.passedCount / b.attempts) * 100) : 0;
        const riskLevel =
          averageScore < 50 ? 'At Risk (<50%)' : averageScore < 65 ? 'Needs Attention' : 'On Track';
        return {
          studentName: b.studentName,
          studentEmail: b.studentEmail,
          courseCode: b.courseCode,
          courseTitle: b.courseTitle,
          attempts: b.attempts,
          averageScore,
          passedCount: b.passedCount,
          passRate,
          riskLevel,
        };
      })
      .sort((a, b) => a.averageScore - b.averageScore || a.studentName.localeCompare(b.studentName));

    const atRiskCount = rows.filter((r) => r.averageScore < 50).length;
    const avgOverall =
      rows.length > 0 ? round2(rows.reduce((sum, r) => sum + r.averageScore, 0) / rows.length) : null;

    return {
      ...baseMeta,
      title: 'Student Performance Report',
      summary: [
        { label: 'Student-Course Rows', value: rows.length },
        { label: 'Avg Score', value: avgOverall !== null ? `${avgOverall}%` : '—' },
        { label: 'At Risk (<50%)', value: atRiskCount },
        { label: 'Total Attempts', value: attempts.length },
      ],
      columns,
      rows,
    };
  }

  if (filters.type === 'assessments') {
    const attempts = await prisma.attempt.findMany({
      where: {
        ...finalizedAttemptFilter,
        assessment: { course: courseWhere },
      },
      include: {
        student: { select: { name: true, email: true } },
        assessment: {
          include: {
            course: { select: { code: true, title: true } },
          },
        },
      },
      orderBy: [{ submittedAt: 'desc' }, { startedAt: 'desc' }],
    });

    const columns: ReportColumn[] = [
      { key: 'courseCode', label: 'Course Code' },
      { key: 'assessmentTitle', label: 'Assessment' },
      { key: 'studentName', label: 'Student Name' },
      { key: 'studentEmail', label: 'Email' },
      { key: 'status', label: 'Attempt Status' },
      { key: 'score', label: 'Score' },
      { key: 'totalMarks', label: 'Total Marks' },
      { key: 'percentage', label: 'Percentage (%)' },
      { key: 'passed', label: 'Passed' },
      { key: 'resultsReleased', label: 'Results Released' },
      { key: 'submittedAt', label: 'Submitted At (UTC)' },
    ];

    const rows = attempts.map((a) => ({
      courseCode: a.assessment.course.code,
      assessmentTitle: a.assessment.title,
      studentName: a.student.name,
      studentEmail: a.student.email,
      status: a.status,
      score: a.score ?? 0,
      totalMarks: a.totalMarks ?? 0,
      percentage: a.percentage ?? 0,
      passed: a.passed === true ? 'Yes' : 'No',
      resultsReleased: a.assessment.resultsReleased ? 'Yes' : 'No',
      submittedAt: a.submittedAt ? a.submittedAt.toISOString().replace('T', ' ').slice(0, 19) : '',
    }));

    const passedCount = attempts.filter((a) => a.passed === true).length;
    const avgPct =
      attempts.length > 0
        ? round2(attempts.reduce((s, a) => s + (a.percentage ?? 0), 0) / attempts.length)
        : null;

    return {
      ...baseMeta,
      title: 'Assessment Attempts Report',
      summary: [
        { label: 'Finalized Attempts', value: rows.length },
        { label: 'Passed', value: passedCount },
        { label: 'Pass Rate', value: rows.length > 0 ? `${round2((passedCount / rows.length) * 100)}%` : '—' },
        { label: 'Avg Score', value: avgPct !== null ? `${avgPct}%` : '—' },
      ],
      columns,
      rows,
    };
  }

  // filters.type === 'topics'
  const attempts = await prisma.attempt.findMany({
    where: {
      ...finalizedAttemptFilter,
      assessment: { course: courseWhere },
    },
    include: {
      assessment: {
        include: {
          course: { select: { id: true, code: true, title: true } },
          questions: {
            select: {
              questionId: true,
              question: { select: { topic: { select: { id: true, title: true } } } },
            },
          },
        },
      },
      answers: { select: { questionId: true, isCorrect: true } },
    },
  });

  const topicStats = computeTopicStatsFromAttempts(attempts);
  const columns: ReportColumn[] = [
    { key: 'courseCode', label: 'Course Code' },
    { key: 'courseTitle', label: 'Course Title' },
    { key: 'topicTitle', label: 'Topic' },
    { key: 'correctCount', label: 'Correct' },
    { key: 'totalAsked', label: 'Total Asked' },
    { key: 'percentage', label: 'Accuracy (%)' },
    { key: 'status', label: 'Status' },
  ];

  const rows = topicStats.map((t) => ({
    courseCode: t.courseCode,
    courseTitle: t.courseTitle,
    topicTitle: t.topicTitle,
    correctCount: t.correctCount,
    totalAsked: t.totalAsked,
    percentage: t.percentage,
    status: t.isWeak ? 'Weak (<50%)' : 'Satisfactory',
  }));

  const weakCount = topicStats.filter((t) => t.isWeak).length;
  const avgTopicPct =
    topicStats.length > 0
      ? round2(topicStats.reduce((s, t) => s + t.percentage, 0) / topicStats.length)
      : null;

  return {
    ...baseMeta,
    title: 'Topic Accuracy Report',
    summary: [
      { label: 'Topics Evaluated', value: rows.length },
      { label: 'Weak Topics (<50%)', value: weakCount },
      { label: 'Avg Topic Accuracy', value: avgTopicPct !== null ? `${avgTopicPct}%` : '—' },
      { label: 'Attempts Included', value: attempts.length },
    ],
    columns,
    rows,
  };
}
