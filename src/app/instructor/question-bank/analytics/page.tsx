'use client';

import { ArrowRight, CheckCircle2, Clock, Layers, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/Badge';
import { QuestionBankNav } from '@/components/question-bank/QuestionBankNav';
import type { QbCourseContext } from '@/components/question-bank/types';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { Difficulty, QuestionStatus } from '@/lib/types';

interface AnalyticsPayload {
  summary: {
    total: number;
    approved: number;
    draft: number;
    rejected: number;
    awaitingApprovalCount: number;
    totalUsages: number;
  };
  byDifficulty: Array<{ difficulty: Difficulty; count: number }>;
  byTopic: Array<{
    topicId: string;
    topicTitle: string;
    courseCode: string;
    count: number;
    approved: number;
    draft: number;
  }>;
  mostReused: Array<{
    id: string;
    prompt: string;
    courseCode: string;
    topicTitle: string;
    difficulty: Difficulty;
    status: QuestionStatus;
    usageCount: number;
  }>;
  awaitingApproval: Array<{
    id: string;
    prompt: string;
    courseCode: string;
    topicTitle: string;
    difficulty: Difficulty;
    source: string;
    createdAt: string;
  }>;
}

const DIFF_COLORS: Record<Difficulty, string> = {
  EASY: '#10b981',
  MEDIUM: '#176B72',
  HARD: '#e11d48',
};

export default function QuestionBankAnalyticsPage() {
  const [courses, setCourses] = useState<QbCourseContext[]>([]);
  const [courseId, setCourseId] = useState('');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
      const [coursesRes, analyticsRes] = await Promise.all([
        apiFetch<{ courses: QbCourseContext[] }>('/api/question-bank/courses'),
        apiFetch<AnalyticsPayload>(`/api/question-bank/analytics${qs}`),
      ]);
      setCourses(coursesRes.courses);
      setData(analyticsRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load question bank analytics');
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    load();
  }, [load]);

  const quickStatus = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    try {
      await apiFetch(`/api/question-bank/questions/${id}/status`, {
        method: 'PATCH',
        body: { status },
      });
      setNotice(`Question marked as ${status}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Status update failed');
    }
  };

  if (loading && !data) return <LoadingState label="Loading Question Bank analytics..." />;
  if (error && !data) return <ErrorState message={error} onRetry={load} />;
  if (!data) return null;

  const { summary } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Question Bank Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Real-time breakdown of question status, difficulty balance, topic coverage, and reuse.
          </p>
        </div>
        <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="input sm:w-64">
          <option value="">All My Courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} — {c.title}
            </option>
          ))}
        </select>
      </div>

      <QuestionBankNav />

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <NoticeBanner tone="error" message={error} onClose={() => setError(null)} />}

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Questions</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-foreground">
            <Layers className="h-5 w-5 text-primary" />
            {summary.total}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Approved</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
            {summary.approved}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Draft / Awaiting</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-amber-600">
            <Clock className="h-5 w-5" />
            {summary.draft}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Rejected</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-rose-600">
            <XCircle className="h-5 w-5" />
            {summary.rejected}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Assessment Reuses</p>
          <p className="mt-1 text-2xl font-bold text-primary">{summary.totalUsages}</p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Questions by Difficulty</h2>
          {summary.total === 0 ? (
            <EmptyState title="No questions yet" />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.byDifficulty}
                    dataKey="count"
                    nameKey="difficulty"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={95}
                    paddingAngle={3}
                  >
                    {data.byDifficulty.map((entry) => (
                      <Cell key={entry.difficulty} fill={DIFF_COLORS[entry.difficulty]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card p-5">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Questions by Topic</h2>
          {data.byTopic.length === 0 ? (
            <EmptyState title="No topic data yet" />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.byTopic} margin={{ top: 8, right: 16, left: 0, bottom: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="topicTitle"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    angle={-15}
                    textAnchor="end"
                    interval={0}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="approved" name="Approved" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="draft" name="Draft" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Most Reused & Awaiting Approval */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-3 text-sm font-semibold text-foreground">Most Reused Questions</h2>
          {data.mostReused.length === 0 ? (
            <EmptyState title="No usage data yet" />
          ) : (
            <ul className="divide-y divide-border">
              {data.mostReused.map((q) => (
                <li key={q.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="blue">{q.courseCode}</Badge>
                      <Badge tone="slate">{q.difficulty}</Badge>
                    </div>
                    <Link
                      href={`/instructor/question-bank/${q.id}`}
                      className="mt-1 block truncate text-sm font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {q.prompt}
                    </Link>
                  </div>
                  <Badge tone="purple">{q.usageCount} use(s)</Badge>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">
              Awaiting Approval ({summary.awaitingApprovalCount})
            </h2>
            <Link href="/instructor/question-bank" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              Open Library <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {data.awaitingApproval.length === 0 ? (
            <EmptyState title="All caught up!" description="No draft questions waiting for review." />
          ) : (
            <ul className="divide-y divide-border">
              {data.awaitingApproval.map((q) => (
                <li key={q.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="blue">{q.courseCode}</Badge>
                      <Badge tone={q.source === 'AI' ? 'purple' : 'slate'}>{q.source}</Badge>
                    </div>
                    <Link
                      href={`/instructor/question-bank/${q.id}`}
                      className="mt-1 block text-sm font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {q.prompt}
                    </Link>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => quickStatus(q.id, 'APPROVED')}
                      className="btn-secondary px-2 py-1 text-xs text-emerald-800 dark:text-emerald-300"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => quickStatus(q.id, 'REJECTED')}
                      className="btn-danger px-2 py-1 text-xs"
                    >
                      Reject
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
