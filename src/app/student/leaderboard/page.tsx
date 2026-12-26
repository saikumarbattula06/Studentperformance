'use client';

import { Flame, Trophy } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface LeaderboardRow {
  rank: number;
  studentId: string;
  name: string;
  points: number;
  streak: number;
  badgeCount: number;
  isCurrentUser: boolean;
}

export default function LeaderboardPage() {
  const [courses, setCourses] = useState<Array<{ id: string; code: string; title: string }>>([]);
  const [courseId, setCourseId] = useState('');
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
      const [cRes, lbRes] = await Promise.all([
        apiFetch<{ courses: Array<{ id: string; code: string; title: string }> }>('/api/student/courses'),
        apiFetch<{ leaderboard: LeaderboardRow[] }>(`/api/achievements/leaderboard${qs}`),
      ]);
      setCourses(cRes.courses);
      setRows(lbRes.leaderboard);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load leaderboard');
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading leaderboard..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Trophy className="h-6 w-6 text-amber-500" />
            Leaderboard
          </h1>
          <p className="text-sm text-muted-foreground">Top learners by verified points (privacy-safe — no emails shown).</p>
        </div>
        <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="input sm:w-64">
          <option value="">All Students</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} — {c.title}
            </option>
          ))}
        </select>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No leaderboard entries yet" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-sm">
            <thead className="bg-surface-table text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Learner</th>
                <th className="px-4 py-3">Points</th>
                <th className="px-4 py-3">Streak</th>
                <th className="px-4 py-3">Badges</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.studentId} className={r.isCurrentUser ? 'bg-brand-50/60' : ''}>
                  <td className="px-4 py-3 font-bold text-muted-foreground">#{r.rank}</td>
                  <td className="px-4 py-3 font-medium text-foreground">
                    {r.name} {r.isCurrentUser && <Badge tone="purple">You</Badge>}
                  </td>
                  <td className="px-4 py-3 font-semibold text-primary">{r.points} pts</td>
                  <td className="px-4 py-3 text-amber-600">
                    <Flame className="mr-1 inline h-3.5 w-3.5" /> {r.streak}d
                  </td>
                  <td className="px-4 py-3"><Badge tone="green">{r.badgeCount}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
