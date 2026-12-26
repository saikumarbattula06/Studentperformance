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
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  ScrollText,
  Search,
  Settings,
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
import { Breadcrumbs } from './ui/Breadcrumbs';
import { CommandPalette } from './ui/CommandPalette';
import { ThemeToggle } from './ui/ThemeToggle';

interface NavItem {
  href: string;
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navByRole: Record<Role, NavItem[]> = {
  ADMIN: [
    { href: '/admin', label: 'Overview', group: 'Admin', icon: LayoutDashboard },
    { href: '/admin/users', label: 'Users', group: 'Admin', icon: Users },
    { href: '/admin/courses', label: 'Courses', group: 'Academics', icon: BookOpen },
    { href: '/admin/institutions', label: 'Institutions', group: 'Academics', icon: Building2 },
    { href: '/admin/reports', label: 'Reports', group: 'Insights', icon: FileSpreadsheet },
    { href: '/admin/announcements', label: 'Notifications', group: 'Comms', icon: Megaphone },
    { href: '/admin/audit-logs', label: 'Audit Logs', group: 'Security', icon: ScrollText },
    { href: '/admin/settings', label: 'Settings', group: 'Account', icon: Settings },
  ],
  INSTRUCTOR: [
    { href: '/instructor', label: 'Overview', group: 'Faculty', icon: LayoutDashboard },
    { href: '/instructor/courses', label: 'My Courses', group: 'Teaching', icon: BookOpen },
    { href: '/instructor/question-bank', label: 'Question Bank', group: 'Authoring', icon: Layers },
    { href: '/instructor/documents', label: 'Document Uploads', group: 'Authoring', icon: FileText },
    { href: '/instructor/explanations', label: 'AI Explanations', group: 'AI Tools', icon: Sparkles },
    { href: '/instructor/exam-generator', label: 'Exam Builder', group: 'AI Tools', icon: Wand2 },
    { href: '/instructor/analytics', label: 'Analytics', group: 'Insights', icon: Activity },
    { href: '/instructor/reports', label: 'Reports', group: 'Insights', icon: FileSpreadsheet },
    { href: '/instructor/announcements', label: 'Announcements', group: 'Comms', icon: Megaphone },
    { href: '/instructor/settings', label: 'Settings', group: 'Account', icon: Settings },
  ],
  STUDENT: [
    { href: '/student', label: 'Overview', group: 'Learning', icon: BarChart3 },
    { href: '/student/courses', label: 'My Courses', group: 'Learning', icon: BookOpen },
    { href: '/student/performance', label: 'Performance', group: 'Progress', icon: Activity },
    { href: '/student/practice', label: 'Practice Tests', group: 'AI Tools', icon: Zap },
    { href: '/student/study-planner', label: 'Study Planner', group: 'AI Tools', icon: CalendarClock },
    { href: '/student/ai-assistant', label: 'AI Learning Assistant', group: 'AI Tools', icon: Bot },
    { href: '/student/achievements', label: 'Achievements', group: 'Progress', icon: Award },
    { href: '/student/certificates', label: 'Certificates', group: 'Progress', icon: GraduationCap },
    { href: '/student/leaderboard', label: 'Leaderboard', group: 'Progress', icon: Trophy },
    { href: '/student/notifications', label: 'Notifications', group: 'Comms', icon: Bell },
    { href: '/student/settings', label: 'Settings', group: 'Account', icon: Settings },
  ],
};

const roleTone = {
  ADMIN: 'purple',
  INSTRUCTOR: 'blue',
  STUDENT: 'green',
} as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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

  const renderLinks = (isCollapsed: boolean, onNavigate?: () => void) => (
    <nav className="flex flex-col gap-0.5 px-3" aria-label="Portal navigation">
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
            title={isCollapsed ? item.label : undefined}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
              isCollapsed ? 'justify-center px-2' : ''
            } ${
              active
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-sidebar-foreground/80 hover:bg-sidebar-hover hover:text-sidebar-foreground'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!isCollapsed && <span className="truncate">{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-background lg:flex">
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} items={items} />

      {/* Desktop sidebar — Light: #FFFFFF, Dark: #10282E */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-all duration-200 lg:flex ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div
          className={`flex h-16 items-center border-b border-sidebar-border ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <GraduationCap className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="leading-tight">
                <p className="truncate text-sm font-bold tracking-tight text-foreground">
                  EduIntelligence AI
                </p>
                <p className="truncate text-[11px] font-medium text-primary">
                  {user.role} Workspace
                </p>
              </div>
            )}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              className="rounded-lg p-1 text-muted-foreground hover:bg-sidebar-hover hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"
            className="mx-auto mt-3 rounded-lg border border-sidebar-border p-1.5 text-muted-foreground hover:bg-sidebar-hover hover:text-foreground"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}

        <div className="flex-1 overflow-y-auto py-4">{renderLinks(collapsed)}</div>

        <div className="border-t border-sidebar-border p-3">
          {!collapsed && (
            <div className="mb-3 rounded-lg bg-surface-subtle p-2.5">
              <p className="truncate text-sm font-semibold text-foreground">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              <div className="mt-1.5">
                <Badge tone={roleTone[user.role]}>{user.role}</Badge>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? 'Sign out' : undefined}
            className="btn-secondary w-full py-2 text-xs"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile header */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-sidebar-border bg-sidebar px-4 lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <div className="rounded-lg bg-primary p-1.5 text-primary-foreground">
            <GraduationCap className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold text-foreground">EduIntelligence AI</span>
        </Link>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette"
            className="rounded-lg p-2 text-muted-foreground hover:bg-sidebar-hover"
          >
            <Search className="h-4 w-4" />
          </button>
          <ThemeToggle className="!h-8 !w-8" />
          <Link
            href={notifHref}
            aria-label="Notifications"
            className="relative rounded-lg p-2 text-muted-foreground hover:bg-sidebar-hover"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="rounded-lg p-2 text-foreground hover:bg-sidebar-hover"
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-[#0B1D22]/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative flex h-full w-64 flex-col border-r border-sidebar-border bg-sidebar shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-4">
              <span className="text-sm font-bold text-foreground">EduIntelligence AI</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="rounded p-1 text-muted-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4">
              {renderLinks(false, () => setMobileOpen(false))}
            </div>
            <div className="border-t border-sidebar-border p-4">
              <p className="truncate text-sm font-semibold text-foreground">{user.name}</p>
              <div className="my-1.5">
                <Badge tone={roleTone[user.role]}>{user.role}</Badge>
              </div>
              <button onClick={handleLogout} className="btn-secondary mt-2 w-full text-xs">
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="hidden h-16 items-center justify-between border-b border-border bg-card px-6 lg:flex">
          <Breadcrumbs />
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-medium text-muted-foreground transition hover:bg-surface-hover hover:text-foreground"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search pages…</span>
              <kbd className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-semibold">
                Ctrl K
              </kbd>
            </button>
            <ThemeToggle />
            <Link
              href={notifHref}
              aria-label="Notifications"
              className="relative inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition hover:bg-surface-hover"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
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
