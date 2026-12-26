'use client';

import { BarChart3, TrendingUp } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface PerformanceData {
  summary: {
    enrolledCourses: number;
    completedCount: number;
    totalPublished: number;
    completionRate: number;
    releasedCount: number;
    passedCount: number;
    averagePercentage: number | null;
    weakTopicCount: number;
  };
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
}

export default function StudentPerformancePage() {
  const [data, setData] = useState<PerformanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<PerformanceData>('/api/student/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load performance analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading performance analytics..." />;
  if (error || !data) return <ErrorState message={error || 'Could not load analytics'} onRetry={load} />;

  const { summary, releasedTrend, topicPerformance } = data;
  const trendChart = releasedTrend.map((r) => ({
    name: r.title.length > 18 ? `${r.title.slice(0, 16)}…` : r.title,
    score: r.percentage,
    course: r.courseCode,
  }));

  const topicChart = topicPerformance.map((t) => ({
    name: t.topicTitle.length > 18 ? `${t.topicTitle.slice(0, 16)}…` : t.topicTitle,
    accuracy: t.percentage,
    isWeak: t.isWeak,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <BarChart3 className="h-6 w-6 text-brand-600 dark:text-brand-400" />
          Performance Analytics
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Based strictly on instructor-released assessment results stored in PostgreSQL.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-5">
          <p className="text-xs font-medium text-muted-foreground">Average Released Score</p>
          <p className="mt-1 font-display text-3xl font-bold text-brand-600 dark:text-brand-400">
            {summary.averagePercentage !== null ? `${summary.averagePercentage}%` : '—'}
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium text-muted-foreground">Released Results</p>
          <p className="mt-1 font-display text-3xl font-bold text-foreground">
            {summary.releasedCount}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{summary.passedCount} passed</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium text-muted-foreground">Completion Rate</p>
          <p className="mt-1 font-display text-3xl font-bold text-emerald-600 dark:text-emerald-400">
            {summary.completionRate}%
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {summary.completedCount}/{summary.totalPublished} published
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium text-muted-foreground">Weak Topics (&lt;50%)</p>
          <p
            className={`mt-1 font-display text-3xl font-bold ${
              summary.weakTopicCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'
            }`}
          >
            {summary.weakTopicCount}
          </p>
        </div>
      </div>

      {releasedTrend.length === 0 ? (
        <EmptyState
          title="No released results yet"
          description="Charts will appear here once your instructor releases graded assessment results."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card p-6">
            <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-foreground">
              <TrendingUp className="h-4 w-4 text-brand-500" />
              Score Trend Over Time
            </h2>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="score" stroke="#176B72" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card p-6">
            <h2 className="mb-4 text-base font-bold text-foreground">
              Topic Accuracy (%)
            </h2>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topicChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="accuracy" radius={[8, 8, 0, 0]}>
                    {topicChart.map((entry, idx) => (
                      <Cell key={idx} fill={entry.isWeak ? '#e11d48' : '#10b981'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {topicPerformance.length > 0 && (
        <div className="card overflow-x-auto">
          <div className="border-b border-border px-5 py-4 dark:border-[#294A50]">
            <h2 className="text-base font-bold text-foreground">Topic Breakdown</h2>
          </div>
          <table className="min-w-full divide-y divide-border text-sm dark:divide-[#294A50]">
            <thead className="bg-surface-table text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground dark:bg-[#142F36] dark:text-[#A8C3C7]">
              <tr>
                <th className="px-5 py-3">Course</th>
                <th className="px-5 py-3">Topic</th>
                <th className="px-5 py-3">Correct / Asked</th>
                <th className="px-5 py-3">Accuracy</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {topicPerformance.map((t) => (
                <tr key={t.topicId}>
                  <td className="px-5 py-3">
                    <Badge tone="blue">{t.courseCode}</Badge>
                  </td>
                  <td className="px-5 py-3 font-medium text-foreground">
                    {t.topicTitle}
                  </td>
                  <td className="px-5 py-3 text-foreground">
                    {t.correctCount}/{t.totalAsked}
                  </td>
                  <td className="px-5 py-3 font-semibold text-foreground">
                    {t.percentage}%
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone={t.isWeak ? 'red' : 'green'}>
                      {t.isWeak ? 'Needs Review' : 'On Track'}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
