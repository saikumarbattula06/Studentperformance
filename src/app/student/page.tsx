'use client';

import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Play,
  TrendingUp,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { AttemptStatus, MaterialType } from '@/lib/types';

interface StudentDashboardData {
  summary: {
    enrolledCourses: number;
    upcomingCount: number;
    completedCount: number;
    totalPublished: number;
    completionRate: number;
    releasedCount: number;
    passedCount: number;
    averagePercentage: number | null;
    weakTopicCount: number;
  };
  courses: Array<{
    id: string;
    code: string;
    title: string;
    instructor: { id: string; name: string } | null;
    topicCount: number;
    publishedAssessmentCount: number;
  }>;
  upcomingAssessments: Array<{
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
  }>;
  completedAssessments: Array<{
    id: string;
    title: string;
    courseCode: string;
    attemptId: string;
    status: AttemptStatus;
    submittedAt: string | null;
    resultsReleased: boolean;
    score?: number | null;
    totalMarks?: number | null;
    percentage?: number | null;
    passed?: boolean | null;
  }>;
  releasedTrend: Array<{
    assessmentId: string;
    title: string;
    courseCode: string;
    submittedAt: string | null;
    score: number;
    totalMarks: number;
    percentage: number;
    passed: boolean;
  }>;
  topicPerformance: Array<{
    topicId: string;
    topicTitle: string;
    courseCode: string;
    correctCount: number;
    totalAsked: number;
    percentage: number;
    isWeak: boolean;
  }>;
  recommendations: Array<{
    topicId: string;
    topicTitle: string;
    courseId: string;
    courseCode: string;
    correctCount: number;
    totalAsked: number;
    percentage: number;
    message: string;
    advice: string;
    materials: Array<{
      id: string;
      title: string;
      type: MaterialType;
      content: string | null;
      url: string | null;
    }>;
  }>;
}

export default function StudentDashboardPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<StudentDashboardData>('/api/student/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleStart = async (assessmentId: string) => {
    if (startingId) return;
    setStartingId(assessmentId);
    setActionError(null);
    try {
      const res = await apiFetch<{ attempt: { id: string } }>(
        `/api/student/assessments/${assessmentId}/start`,
        { method: 'POST' }
      );
      router.push(`/student/assessments/${res.attempt.id}`);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not start assessment');
      setStartingId(null);
    }
  };

  if (loading) return <LoadingState label="Loading your learning dashboard..." />;
  if (error || !data) return <ErrorState message={error || 'Could not load dashboard'} onRetry={load} />;

  const { summary } = data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Student Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Welcome back, {user?.name}. Track your courses, assessments, released scores, and study recommendations.
        </p>
      </div>

      {actionError && (
        <NoticeBanner tone="error" message={actionError} onClose={() => setActionError(null)} />
      )}

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Enrolled Courses</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{summary.enrolledCourses}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Upcoming</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{summary.upcomingCount}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Completed</p>
          <p className="mt-1 text-2xl font-bold text-foreground">
            {summary.completedCount}/{summary.totalPublished}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
            <div
              className="h-full rounded-full bg-brand-600 transition-all"
              style={{ width: `${Math.min(100, summary.completionRate)}%` }}
            />
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">{summary.completionRate}% complete</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Avg Released Score</p>
          <p className="mt-1 text-2xl font-bold text-emerald-800 dark:text-emerald-300">
            {summary.averagePercentage !== null ? `${summary.averagePercentage}%` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {summary.releasedCount} released · {summary.passedCount} passed
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Weak Topics (&lt;50%)</p>
          <p className={`mt-1 text-2xl font-bold ${summary.weakTopicCount > 0 ? 'text-red-700 dark:text-red-300' : 'text-foreground'}`}>
            {summary.weakTopicCount}
          </p>
        </div>
      </div>

      {/* Recommendations */}
      {data.recommendations.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            <h2 className="text-lg font-semibold text-foreground">Recommended Practice (Topics Below 50%)</h2>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {data.recommendations.map((rec) => (
              <div key={rec.topicId} className="card border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/30 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone="blue">{rec.courseCode}</Badge>
                    <h3 className="font-semibold text-foreground">{rec.topicTitle}</h3>
                  </div>
                  <Badge tone="red">
                    {rec.percentage}% ({rec.correctCount}/{rec.totalAsked})
                  </Badge>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{rec.advice}</p>

                {rec.materials.length > 0 ? (
                  <ul className="mt-3 space-y-1.5">
                    {rec.materials.map((m) => (
                      <li key={m.id} className="flex items-start gap-2 rounded-md border border-amber-200/70 dark:border-amber-800/60 bg-card px-3 py-2 text-xs">
                        {m.type === 'LINK' ? (
                          <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                        ) : (
                          <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <div className="min-w-0 flex-1">
                          {m.type === 'LINK' && m.url ? (
                            <a href={m.url} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
                              {m.title}
                            </a>
                          ) : (
                            <p className="font-medium text-foreground">{m.title}</p>
                          )}
                          {m.type === 'TEXT' && m.content && (
                            <p className="mt-0.5 line-clamp-2 text-muted-foreground">{m.content}</p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 rounded-md border border-dashed border-amber-300 dark:border-amber-700/70 bg-card/70 px-3 py-2 text-xs text-muted-foreground">
                    No materials uploaded yet for this topic — review your notes and practice fundamentals.
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Upcoming Assessments */}
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">Upcoming Assessments</h2>
          {data.upcomingAssessments.length === 0 ? (
            <EmptyState title="All caught up!" description="No pending assessments right now." />
          ) : (
            <div className="space-y-2.5">
              {data.upcomingAssessments.map((a) => (
                <div key={a.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="blue">{a.courseCode}</Badge>
                      <Badge tone={a.status === 'IN_PROGRESS' ? 'amber' : 'slate'}>
                        {a.status === 'IN_PROGRESS' ? 'In Progress' : 'Not Started'}
                      </Badge>
                    </div>
                    <p className="mt-1.5 font-semibold text-foreground">{a.title}</p>
                    <p className="text-xs text-muted-foreground">
                      <Clock className="mr-1 inline h-3 w-3" />
                      {a.durationMinutes} min · {a.questionCount} questions · Pass: {a.passingMarks}
                    </p>
                  </div>
                  {a.attemptId ? (
                    <Link href={`/student/assessments/${a.attemptId}`} className="btn-primary text-xs">
                      <Play className="h-3.5 w-3.5" /> Resume
                    </Link>
                  ) : (
                    <button
                      onClick={() => handleStart(a.id)}
                      disabled={startingId === a.id}
                      className="btn-primary text-xs"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {startingId === a.id ? 'Starting...' : 'Start'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Completed Assessments */}
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">Completed Assessments</h2>
          {data.completedAssessments.length === 0 ? (
            <EmptyState title="No submissions yet" description="Completed assessments will appear here." />
          ) : (
            <div className="space-y-2.5">
              {data.completedAssessments.map((a) => (
                <div key={a.attemptId} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="blue">{a.courseCode}</Badge>
                      <Badge tone={a.status === 'EXPIRED' ? 'red' : 'green'}>{a.status}</Badge>
                      {a.resultsReleased ? (
                        <Badge tone={a.passed ? 'green' : 'red'}>
                          {a.score}/{a.totalMarks} ({a.percentage}%)
                        </Badge>
                      ) : (
                        <Badge tone="amber">Pending Release</Badge>
                      )}
                    </div>
                    <p className="mt-1.5 font-semibold text-foreground">{a.title}</p>
                  </div>
                  <Link href={`/student/assessments/${a.attemptId}`} className="btn-secondary text-xs">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {a.resultsReleased ? 'View Results' : 'View'}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Topic-wise Performance */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold text-foreground">Topic-Wise Performance (Released Results)</h2>
        </div>
        {data.topicPerformance.length === 0 ? (
          <EmptyState
            title="No released topic scores yet"
            description="Topic-wise accuracy will appear once your instructor releases assessment results."
          />
        ) : (
          <div className="card space-y-4 p-5">
            {data.topicPerformance.map((t) => (
              <div key={t.topicId}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2">
                    <Badge tone="slate">{t.courseCode}</Badge>
                    <span className="font-medium text-foreground">{t.topicTitle}</span>
                    {t.isWeak && <Badge tone="red">Needs Practice</Badge>}
                  </div>
                  <span className={`font-semibold ${t.isWeak ? 'text-red-600' : 'text-emerald-800 dark:text-emerald-300'}`}>
                    {t.percentage}% ({t.correctCount}/{t.totalAsked})
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                  <div
                    className={`h-full rounded-full transition-all ${t.isWeak ? 'bg-red-500' : 'bg-emerald-50 dark:bg-emerald-950/400'}`}
                    style={{ width: `${Math.min(100, t.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Released Progress Trend */}
      {data.releasedTrend.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">Score Progress</h2>
          <div className="card overflow-x-auto">
            <table className="min-w-full divide-y divide-border text-sm">
              <thead className="bg-surface-table text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Assessment</th>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Percentage</th>
                  <th className="px-4 py-3">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.releasedTrend.map((r) => (
                  <tr key={r.assessmentId}>
                    <td className="px-4 py-3 font-medium text-foreground">{r.title}</td>
                    <td className="px-4 py-3"><Badge tone="blue">{r.courseCode}</Badge></td>
                    <td className="px-4 py-3 text-muted-foreground">{r.score}/{r.totalMarks}</td>
                    <td className="px-4 py-3 font-semibold text-foreground">{r.percentage}%</td>
                    <td className="px-4 py-3">
                      <Badge tone={r.passed ? 'green' : 'red'}>{r.passed ? 'Passed' : 'Not Passed'}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Enrolled Courses */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Enrolled Courses</h2>
          <Link href="/student/courses" className="text-xs font-medium text-primary hover:underline">
            View all
          </Link>
        </div>
        {data.courses.length === 0 ? (
          <EmptyState title="No enrolled courses" description="Courses will appear once an admin enrolls you." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {data.courses.map((c) => (
              <Link
                key={c.id}
                href={`/student/courses/${c.id}`}
                className="card group flex items-center justify-between p-4 transition hover:border-brand-300"
              >
                <div>
                  <Badge tone="blue">{c.code}</Badge>
                  <p className="mt-1.5 font-semibold text-foreground group-hover:text-primary">{c.title}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <BookOpen className="h-3.5 w-3.5" />
                    {c.topicCount} topics · {c.publishedAssessmentCount} published assessments
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground transition group-hover:text-primary" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
