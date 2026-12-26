'use client';

import { Award, Download, Flame, Star, Trophy } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError, downloadCsv } from '@/lib/api';

interface GamificationData {
  points: number;
  streak: { currentStreak: number; longestStreak: number; weeklyGoalDays: number };
  achievements: Array<{
    id: string;
    title: string;
    description: string;
    category: string;
    pointsReward: number;
    unlocked: boolean;
    unlockedAt: string | null;
  }>;
  transactions: Array<{
    id: string;
    points: number;
    reason: string;
    createdAt: string;
  }>;
  certificates: Array<{
    id: string;
    certificateCode: string;
    title: string;
    completionPercent: number;
    issuedAt: string;
  }>;
}

export default function AchievementsPage() {
  const [data, setData] = useState<GamificationData | null>(null);
  const [courses, setCourses] = useState<Array<{ id: string; code: string; title: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [gRes, cRes] = await Promise.all([
        apiFetch<GamificationData>('/api/achievements/me'),
        apiFetch<{ courses: Array<{ id: string; code: string; title: string }> }>('/api/student/courses'),
      ]);
      setData(gRes);
      setCourses(cRes.courses);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load achievements');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const claimCertificate = async (courseId: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/achievements/certificates/courses/${courseId}`, { method: 'POST' });
      setNotice('Course completion certificate issued!');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Not yet eligible for certificate');
    }
  };

  if (loading) return <LoadingState label="Loading achievements & certificates..." />;
  if (error && !data) return <ErrorState message={error} onRetry={load} />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <Award className="h-6 w-6 text-primary" />
          Points, Achievements & Certificates
        </h1>
        <p className="text-sm text-muted-foreground">
          Track your verified learning points, daily streaks, badges, and downloadable PDF certificates.
        </p>
      </div>

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <NoticeBanner tone="error" message={error} onClose={() => setError(null)} />}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white">
          <p className="text-xs font-medium text-brand-100">Total Learning Points</p>
          <p className="mt-1 flex items-center gap-2 text-3xl font-bold">
            <Star className="h-6 w-6 text-amber-300" /> {data.points}
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium text-muted-foreground">Current Streak</p>
          <p className="mt-1 flex items-center gap-2 text-3xl font-bold text-amber-600">
            <Flame className="h-6 w-6" /> {data.streak.currentStreak} day(s)
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Longest: {data.streak.longestStreak} day(s)</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium text-muted-foreground">Badges Unlocked</p>
          <p className="mt-1 flex items-center gap-2 text-3xl font-bold text-emerald-800 dark:text-emerald-300">
            <Trophy className="h-6 w-6" />
            {data.achievements.filter((a) => a.unlocked).length}/{data.achievements.length}
          </p>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Achievement Badges</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.achievements.map((a) => (
            <div
              key={a.id}
              className={`card p-4 ${a.unlocked ? 'border-emerald-300 dark:border-emerald-700/70 bg-emerald-50/50 dark:bg-emerald-950/30' : 'opacity-70'}`}
            >
              <div className="flex items-center justify-between">
                <Badge tone={a.unlocked ? 'green' : 'slate'}>{a.unlocked ? 'Unlocked' : 'Locked'}</Badge>
                <span className="text-xs font-semibold text-primary">+{a.pointsReward} pts</span>
              </div>
              <h3 className="mt-2 font-semibold text-foreground">{a.title}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">{a.description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Course Completion Certificates</h2>
        {data.certificates.length > 0 && (
          <div className="grid gap-3 md:grid-cols-2">
            {data.certificates.map((cert) => (
              <div key={cert.id} className="card flex items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-semibold text-foreground">{cert.title}</p>
                  <p className="text-xs text-muted-foreground">ID: {cert.certificateCode}</p>
                </div>
                <button
                  onClick={() => downloadCsv(`/api/achievements/certificates/${cert.id}/pdf`, `${cert.certificateCode}.pdf`)}
                  className="btn-primary px-3 py-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="card flex flex-wrap items-center gap-2 p-4">
          <span className="text-xs font-medium text-muted-foreground">Check eligibility:</span>
          {courses.map((c) => (
            <button key={c.id} onClick={() => claimCertificate(c.id)} className="btn-secondary px-3 py-1 text-xs">
              Claim {c.code} Certificate
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Point History</h2>
        {data.transactions.length === 0 ? (
          <EmptyState title="No points earned yet" description="Complete practice quizzes, study tasks, or assessments to earn points." />
        ) : (
          <div className="card divide-y divide-border">
            {data.transactions.map((t) => (
              <div key={t.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <div>
                  <p className="font-medium text-foreground">{t.reason}</p>
                  <p className="text-xs text-muted-foreground">{new Date(t.createdAt).toLocaleString()}</p>
                </div>
                <Badge tone="green">+{t.points} pts</Badge>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
