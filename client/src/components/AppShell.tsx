'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Building2,
  CalendarClock,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  ScrollText,
  Sparkles,
  Trophy,
  Users,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { getRoleLoginPath, type Role } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { Badge } from './Badge';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navByRole: Record<Role, NavItem[]> = {
  ADMIN: [
    { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/admin/users', label: 'Users', icon: Users },
    { href: '/admin/courses', label: 'Courses', icon: BookOpen },
    { href: '/admin/institutions', label: 'Institutions', icon: Building2 },
    { href: '/admin/reports', label: 'Reports', icon: FileSpreadsheet },
    { href: '/admin/announcements', label: 'Announcements', icon: Megaphone },
    { href: '/admin/audit-logs', label: 'Audit Logs', icon: ScrollText },
  ],
  INSTRUCTOR: [
    { href: '/instructor', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/instructor/courses', label: 'My Courses', icon: BookOpen },
    { href: '/instructor/question-bank', label: 'Question Bank', icon: Layers },
    { href: '/instructor/documents', label: 'Documents', icon: FileText },
    { href: '/instructor/explanations', label: 'AI Explanations', icon: Sparkles },
    { href: '/instructor/exam-generator', label: 'Exam Generator', icon: Wand2 },
    { href: '/instructor/analytics', label: 'Analytics & Risk', icon: Activity },
    { href: '/instructor/reports', label: 'Reports', icon: FileSpreadsheet },
    { href: '/instructor/announcements', label: 'Announcements', icon: Megaphone },
  ],
  STUDENT: [
    { href: '/student', label: 'Dashboard', icon: BarChart3 },
    { href: '/student/courses', label: 'My Courses', icon: BookOpen },
    { href: '/student/practice', label: 'Adaptive Practice', icon: Zap },
    { href: '/student/study-planner', label: 'Study Planner', icon: CalendarClock },
    { href: '/student/ai-assistant', label: 'AI Assistant', icon: Bot },
    { href: '/student/achievements', label: 'Achievements', icon: Award },
    { href: '/student/leaderboard', label: 'Leaderboard', icon: Trophy },
    { href: '/student/notifications', label: 'Notifications', icon: Bell },
  ],
};

const roleTone = {
  ADMIN: 'purple',
  INSTRUCTOR: 'blue',
  STUDENT: 'green',
} as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    apiFetch<{ unreadCount: number }>('/api/notifications/unread-count')
      .then((res) => {
        if (!cancelled) setUnreadCount(res.unreadCount);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user, pathname]);

  if (!user) return null;

  const items = navByRole[user.role];
  const notifHref =
    user.role === 'STUDENT'
      ? '/student/notifications'
      : user.role === 'INSTRUCTOR'
        ? '/instructor/announcements'
        : '/admin/announcements';

  const handleLogout = async () => {
    const destination = getRoleLoginPath(user.role);
    await logout();
    router.replace(destination);
  };

  const renderLinks = (onNavigate?: () => void) => (
    <nav className="flex flex-col gap-0.5 px-3">
      {items.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === `/${user.role.toLowerCase()}`
            ? pathname === item.href
            : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
              active
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {/* Desktop sidebar — deep navy enterprise theme */}
      <aside className="hidden w-64 shrink-0 flex-col bg-slate-950 text-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-800 px-5">
          <div className="rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 p-1.5 text-white shadow">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-bold tracking-tight text-white">EduIntelligence AI</p>
            <p className="text-[11px] text-indigo-300">Academic Intelligence LMS</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4">{renderLinks()}</div>

        <div className="border-t border-slate-800 p-4">
          <div className="mb-3">
            <p className="truncate text-sm font-semibold text-white">{user.name}</p>
            <p className="truncate text-xs text-slate-400">{user.email}</p>
            <div className="mt-1.5">
              <Badge tone={roleTone[user.role]}>{user.role}</Badge>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile header */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-800 bg-slate-950 px-4 text-white lg:hidden">
        <div className="flex items-center gap-2">
          <div className="rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 p-1.5 text-white">
            <GraduationCap className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold">EduIntelligence AI</span>
        </div>
        <div className="flex items-center gap-2">
          <Link href={notifHref} className="relative rounded-lg p-2 text-slate-300 hover:bg-slate-800">
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </Link>
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="rounded-lg p-2 text-slate-300 hover:bg-slate-800"
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setMobileOpen(false)} />
          <div className="relative flex h-full w-64 flex-col bg-slate-950 text-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-800 px-4">
              <span className="text-sm font-bold">EduIntelligence AI</span>
              <button onClick={() => setMobileOpen(false)} className="rounded p-1 text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4">{renderLinks(() => setMobileOpen(false))}</div>
            <div className="border-t border-slate-800 p-4">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <div className="my-1.5">
                <Badge tone={roleTone[user.role]}>{user.role}</Badge>
              </div>
              <button
                onClick={handleLogout}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Desktop top bar */}
        <header className="hidden h-14 items-center justify-between border-b border-slate-200 bg-white px-6 lg:flex">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            {user.role} Portal · EduIntelligence AI
          </p>
          <div className="flex items-center gap-3">
            <Link
              href={notifHref}
              className="relative inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Bell className="h-4 w-4 text-slate-600" />
              {unreadCount > 0 && (
                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        <main className="min-w-0 flex-1">
          <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
