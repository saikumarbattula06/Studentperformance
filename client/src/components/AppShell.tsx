'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  BookOpen,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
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
    { href: '/admin/reports', label: 'Reports', icon: FileSpreadsheet },
  ],
  INSTRUCTOR: [
    { href: '/instructor', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/instructor/courses', label: 'My Courses', icon: BookOpen },
    { href: '/instructor/question-bank', label: 'Question Bank', icon: Layers },
    { href: '/instructor/reports', label: 'Reports', icon: FileSpreadsheet },
  ],
  STUDENT: [
    { href: '/student', label: 'Dashboard', icon: BarChart3 },
    { href: '/student/courses', label: 'My Courses', icon: BookOpen },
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

  if (!user) return null;

  const items = navByRole[user.role];

  const handleLogout = async () => {
    const destination = getRoleLoginPath(user.role);
    await logout();
    router.replace(destination);
  };

  const renderLinks = (onNavigate?: () => void) => (
    <nav className="flex flex-col gap-1 px-3">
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
                ? 'bg-brand-50 text-brand-700'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <div className="rounded-lg bg-brand-600 p-1.5 text-white">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-bold text-slate-900">LearnPulse</p>
            <p className="text-[11px] text-slate-500">Performance Analytics</p>
          </div>
        </div>

        <div className="flex-1 py-4">{renderLinks()}</div>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-3">
            <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
            <div className="mt-1.5">
              <Badge tone={roleTone[user.role]}>{user.role}</Badge>
            </div>
          </div>
          <button onClick={handleLogout} className="btn-secondary w-full justify-center">
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile header */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <div className="flex items-center gap-2">
          <div className="rounded-lg bg-brand-600 p-1.5 text-white">
            <GraduationCap className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold text-slate-900">LearnPulse</span>
        </div>
        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <div className="relative flex h-full w-64 flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <span className="text-sm font-bold text-slate-900">LearnPulse</span>
              <button onClick={() => setMobileOpen(false)} className="rounded p-1 text-slate-500">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 py-4">{renderLinks(() => setMobileOpen(false))}</div>
            <div className="border-t border-slate-200 p-4">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <div className="my-1.5">
                <Badge tone={roleTone[user.role]}>{user.role}</Badge>
              </div>
              <button onClick={handleLogout} className="btn-secondary mt-2 w-full">
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main content */}
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">{children}</div>
      </main>
    </div>
  );
}
