'use client';

import {
  ArrowRight,
  BookOpen,
  Building2,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  ScrollText,
  Users,
} from 'lucide-react';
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
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400',
    },
    {
      label: 'Total Instructors',
      value: summary.totalInstructors,
      sub: `${summary.activeInstructors} active`,
      icon: Users,
      color: 'text-brand-600 bg-brand-50 dark:bg-brand-950/60 dark:text-brand-400',
    },
    {
      label: 'Total Courses',
      value: summary.totalCourses,
      sub: `${summary.activeCourses} active · ${summary.totalEnrollments} enrollments`,
      icon: BookOpen,
      color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-400',
    },
    {
      label: 'Total Assessments',
      value: summary.totalAssessments,
      sub: `${summary.publishedAssessments} published · ${summary.resultsReleasedAssessments} released · ${summary.finalizedAttempts} attempts`,
      icon: ClipboardCheck,
      color: 'text-purple-600 bg-purple-50 dark:bg-purple-950/60 dark:text-purple-400',
    },
  ];

  const shortcuts = [
    {
      href: '/admin/users',
      title: 'Manage Users',
      desc: 'Create, edit, search, and deactivate students, instructors, and admins.',
      icon: Users,
    },
    {
      href: '/admin/courses',
      title: 'Courses & Enrollments',
      desc: 'Assign instructors, manage enrollments, and safely delete courses.',
      icon: BookOpen,
    },
    {
      href: '/admin/institutions',
      title: 'Institutions & Structure',
      desc: 'Configure institutions, departments, academic years, and semesters.',
      icon: Building2,
    },
    {
      href: '/admin/reports',
      title: 'Reports & Exports',
      desc: 'Generate formula-safe CSV and PDF exports from real database records.',
      icon: FileSpreadsheet,
    },
    {
      href: '/admin/audit-logs',
      title: 'Audit Logs',
      desc: 'Review tracked administrative actions and course governance events.',
      icon: ScrollText,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Admin Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">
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
                  <p className="text-xs font-medium text-muted-foreground">{c.label}</p>
                  <p className="mt-1 font-display text-3xl font-bold text-foreground">
                    {c.value}
                  </p>
                </div>
                <div className={`rounded-xl p-2.5 ${c.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">{c.sub}</p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shortcuts.map((s) => {
          const Icon = s.icon;
          return (
            <Link
              key={s.href}
              href={s.href}
              className="card-hover group flex items-start justify-between gap-4 p-5"
            >
              <div>
                <Icon className="h-5 w-5 text-brand-600 dark:text-brand-400" />
                <h2 className="mt-3 font-semibold text-foreground group-hover:text-brand-600 dark:text-white dark:group-hover:text-brand-400">
                  {s.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {s.desc}
                </p>
              </div>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary dark:group-hover:text-brand-400" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
