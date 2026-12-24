'use client';

import { AlertTriangle, ArrowRight, BookOpen } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface InstructorDashboardData {
  summary: {
    totalCourses: number;
    totalEnrollments: number;
    totalAssessments: number;
    totalAttempts: number;
    inProgressAttempts: number;
    averageScore: number | null;
    passRate: number | null;
    weakTopicCount: number;
  };
  courses: Array<{
    id: string;
    code: string;
    title: string;
    isActive: boolean;
    enrollmentsCount: number;
    topicsCount: number;
    assessmentsCount: number;
    attemptsCount: number;
    averageScore: number | null;
    passRate: number | null;
  }>;
  weakTopics: Array<{
    topicId: string;
    topicTitle: string;
    courseCode: string;
    correctCount: number;
    totalAsked: number;
    percentage: number;
  }>;
  studentPerformance: Array<{
    studentId: string;
    name: string;
    email: string;
    courseId: string;
    courseCode: string;
    attempts: number;
    averageScore: number;
    passedCount: number;
    passRate: number;
  }>;
}

export default function InstructorDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<InstructorDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<InstructorDashboardData>('/api/instructor/dashboard');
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

  if (loading) return <LoadingState label="Loading instructor analytics..." />;
  if (error || !data) return <ErrorState message={error || 'Could not load dashboard'} onRetry={load} />;

  const { summary } = data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Instructor Dashboard</h1>
        <p className="text-sm text-slate-600">
          Welcome back, {user?.name}. Live analytics across your assigned courses only.
        </p>
      </div>

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500">My Courses</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary.totalCourses}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500">Enrollments</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary.totalEnrollments}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500">Finalized Attempts</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary.totalAttempts}</p>
          {summary.inProgressAttempts > 0 && (
            <p className="mt-0.5 text-[11px] text-amber-600">{summary.inProgressAttempts} in progress</p>
          )}
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500">Average Score</p>
          <p className="mt-1 text-2xl font-bold text-brand-700">
            {summary.averageScore !== null ? `${summary.averageScore}%` : '—'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500">Pass Rate</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {summary.passRate !== null ? `${summary.passRate}%` : '—'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-slate-500">Weak Topics</p>
          <p className={`mt-1 text-2xl font-bold ${summary.weakTopicCount > 0 ? 'text-red-600' : 'text-slate-900'}`}>
            {summary.weakTopicCount}
          </p>
        </div>
      </div>

      {/* Weak Topics */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-red-600" />
          <h2 className="text-lg font-semibold text-slate-900">Weak Topics Across Your Courses (&lt;50%)</h2>
        </div>
        {data.weakTopics.length === 0 ? (
          <EmptyState
            title="No weak topics detected"
            description="Topics scoring strictly below 50% across finalized attempts will appear here."
          />
        ) : (
          <div className="card overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Topic</th>
                  <th className="px-4 py-3">Correct / Asked</th>
                  <th className="px-4 py-3">Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.weakTopics.map((t) => (
                  <tr key={t.topicId}>
                    <td className="px-4 py-3"><Badge tone="blue">{t.courseCode}</Badge></td>
                    <td className="px-4 py-3 font-medium text-slate-900">{t.topicTitle}</td>
                    <td className="px-4 py-3 text-slate-600">{t.correctCount}/{t.totalAsked}</td>
                    <td className="px-4 py-3"><Badge tone="red">{t.percentage}%</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Student Performance */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Student Performance</h2>
        {data.studentPerformance.length === 0 ? (
          <EmptyState
            title="No finalized attempts yet"
            description="Student performance rows will appear once students submit assessments in your courses."
          />
        ) : (
          <div className="card overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Attempts</th>
                  <th className="px-4 py-3">Avg Score</th>
                  <th className="px-4 py-3">Pass Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.studentPerformance.map((s) => (
                  <tr key={`${s.studentId}-${s.courseId}`}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{s.name}</p>
                      <p className="text-xs text-slate-500">{s.email}</p>
                    </td>
                    <td className="px-4 py-3"><Badge tone="blue">{s.courseCode}</Badge></td>
                    <td className="px-4 py-3 text-slate-700">{s.attempts}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{s.averageScore}%</td>
                    <td className="px-4 py-3">
                      <Badge tone={s.passRate >= 50 ? 'green' : 'red'}>
                        {s.passRate}% ({s.passedCount}/{s.attempts})
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Course Overview */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Your Courses</h2>
        {data.courses.length === 0 ? (
          <EmptyState title="No assigned courses" description="Ask an administrator to assign you to a course." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {data.courses.map((c) => (
              <Link
                key={c.id}
                href={`/instructor/courses/${c.id}`}
                className="card group flex flex-col justify-between p-5 transition hover:border-brand-300"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="blue">{c.code}</Badge>
                    <Badge tone={c.isActive ? 'green' : 'red'}>{c.isActive ? 'Active' : 'Inactive'}</Badge>
                  </div>
                  <h3 className="mt-2 font-semibold text-slate-900 group-hover:text-brand-700">{c.title}</h3>
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <BookOpen className="h-3.5 w-3.5" />
                    {c.enrollmentsCount} students · {c.assessmentsCount} assessments · {c.attemptsCount} attempts
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span>
                    Avg: {c.averageScore !== null ? `${c.averageScore}%` : '—'} · Pass:{' '}
                    {c.passRate !== null ? `${c.passRate}%` : '—'}
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-brand-600" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
