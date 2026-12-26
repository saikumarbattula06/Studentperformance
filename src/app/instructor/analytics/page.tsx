'use client';

import { Activity, AlertTriangle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface AtRiskStudent {
  studentId: string;
  studentName: string;
  studentEmail: string;
  courseCode: string;
  averageScore: number | null;
  completedCount: number;
  publishedCount: number;
  riskLevel: 'HIGH' | 'MODERATE' | 'LOW';
  reasons: string[];
}

interface CourseCompRow {
  courseCode: string;
  courseTitle: string;
  averageScore: number;
  passRate: number;
  attempts: number;
}

export default function InstructorAnalyticsPage() {
  const [disclaimer, setDisclaimer] = useState('');
  const [students, setStudents] = useState<AtRiskStudent[]>([]);
  const [courses, setCourses] = useState<CourseCompRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [riskRes, compRes] = await Promise.all([
        apiFetch<{ disclaimer: string; students: AtRiskStudent[] }>('/api/analytics/at-risk'),
        apiFetch<{ courses: CourseCompRow[] }>('/api/analytics/course-comparison'),
      ]);
      setDisclaimer(riskRes.disclaimer);
      setStudents(riskRes.students);
      setCourses(compRes.courses);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading advanced analytics & risk indicators..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <Activity className="h-6 w-6 text-primary" />
          Course Analytics & At-Risk Students
        </h1>
        <p className="text-sm text-muted-foreground">
          Transparent performance comparisons and explainable educator support indicators.
        </p>
      </div>

      <div className="card p-5">
        <h2 className="mb-4 text-sm font-semibold text-foreground">Course Score & Pass-Rate Comparison</h2>
        {courses.length === 0 ? (
          <EmptyState title="No courses yet" />
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={courses}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="courseCode" />
                <YAxis domain={[0, 100]} />
                <Tooltip />
                <Legend />
                <Bar dataKey="averageScore" name="Avg Score (%)" fill="#176B72" radius={[4, 4, 0, 0]} />
                <Bar dataKey="passRate" name="Pass Rate (%)" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-amber-600" />
          <h2 className="text-base font-semibold text-foreground">Explainable At-Risk Student Indicators ({students.length})</h2>
        </div>
        <p className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          {disclaimer}
        </p>
        {students.length === 0 ? (
          <EmptyState title="No at-risk flags" description="All active students are currently on track." />
        ) : (
          <div className="card overflow-x-auto">
            <table className="min-w-full divide-y divide-border text-sm">
              <thead className="bg-surface-table text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Level</th>
                  <th className="px-4 py-3">Avg / Completion</th>
                  <th className="px-4 py-3">Indicator Reasons</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {students.map((s) => (
                  <tr key={`${s.studentId}-${s.courseCode}`}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{s.studentName}</p>
                      <p className="text-xs text-muted-foreground">{s.studentEmail}</p>
                    </td>
                    <td className="px-4 py-3"><Badge tone="blue">{s.courseCode}</Badge></td>
                    <td className="px-4 py-3">
                      <Badge tone={s.riskLevel === 'HIGH' ? 'red' : 'amber'}>{s.riskLevel}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      Avg: {s.averageScore !== null ? `${s.averageScore}%` : '—'} · {s.completedCount}/{s.publishedCount} done
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      <ul className="space-y-0.5">
                        {s.reasons.map((r, i) => (
                          <li key={i}>• {r}</li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
