'use client';

import { ArrowRight, BookOpen, ClipboardCheck, GraduationCap, Users } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { ErrorState, LoadingState } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface AdminDashboardData {
  summary: {
    totalStudents: number;
    activeStudents: number;
    totalInstructors: number;
    activeInstructors: number;
    totalCourses: number;
    activeCourses: number;
    totalAssessments: number;
    publishedAssessments: number;
    resultsReleasedAssessments: number;
    totalEnrollments: number;
    finalizedAttempts: number;
  };
}

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AdminDashboardData>('/api/admin/dashboard');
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

  if (loading) return <LoadingState label="Loading platform summary..." />;
  if (error || !data) return <ErrorState message={error || 'Could not load dashboard'} onRetry={load} />;

  const { summary } = data;

  const cards = [
    {
      label: 'Total Students',
      value: summary.totalStudents,
      sub: `${summary.activeStudents} active`,
      icon: GraduationCap,
      color: 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Total Instructors',
      value: summary.totalInstructors,
      sub: `${summary.activeInstructors} active`,
      icon: Users,
      color: 'text-brand-600 bg-brand-50',
    },
    {
      label: 'Total Courses',
      value: summary.totalCourses,
      sub: `${summary.activeCourses} active · ${summary.totalEnrollments} enrollments`,
      icon: BookOpen,
      color: 'text-blue-600 bg-blue-50',
    },
    {
      label: 'Total Assessments',
      value: summary.totalAssessments,
      sub: `${summary.publishedAssessments} published · ${summary.resultsReleasedAssessments} released · ${summary.finalizedAttempts} attempts`,
      icon: ClipboardCheck,
      color: 'text-purple-600 bg-purple-50',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admin Dashboard</h1>
        <p className="text-sm text-slate-600">
          Welcome back, {user?.name}. Live platform counts from PostgreSQL.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="card p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500">{c.label}</p>
                  <p className="mt-1 text-3xl font-bold text-slate-900">{c.value}</p>
                </div>
                <div className={`rounded-lg p-2.5 ${c.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-500">{c.sub}</p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/admin/users" className="card group flex items-center justify-between p-5 transition hover:border-brand-300">
          <div>
            <h2 className="font-semibold text-slate-900 group-hover:text-brand-700">Manage Users</h2>
            <p className="mt-0.5 text-xs text-slate-500">Create, edit, search, and deactivate students, instructors, and admins.</p>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-brand-600" />
        </Link>
        <Link href="/admin/courses" className="card group flex items-center justify-between p-5 transition hover:border-brand-300">
          <div>
            <h2 className="font-semibold text-slate-900 group-hover:text-brand-700">Manage Courses & Enrollments</h2>
            <p className="mt-0.5 text-xs text-slate-500">Assign instructors and enroll or remove students.</p>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-brand-600" />
        </Link>
      </div>
    </div>
  );
}
