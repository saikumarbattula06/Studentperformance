'use client';

import { ChevronRight, Home } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LABEL_MAP: Record<string, string> = {
  admin: 'Admin',
  instructor: 'Instructor',
  student: 'Student',
  courses: 'Courses',
  users: 'Users',
  institutions: 'Institutions',
  reports: 'Reports',
  announcements: 'Announcements',
  'audit-logs': 'Audit Logs',
  'question-bank': 'Question Bank',
  import: 'Bulk Import',
  analytics: 'Analytics',
  documents: 'Documents',
  explanations: 'AI Explanations',
  'exam-generator': 'Exam Generator',
  practice: 'Practice Zone',
  'study-planner': 'Study Planner',
  'ai-assistant': 'AI Assistant',
  achievements: 'Achievements',
  leaderboard: 'Leaderboard',
  notifications: 'Notifications',
  assessments: 'Assessments',
  certificates: 'Certificates',
  performance: 'Performance',
  settings: 'Settings',
};

export function Breadcrumbs() {
  const pathname = usePathname() ?? '';
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex dark:text-[#A8C3C7]">
      <Link
        href={`/${segments[0]}`}
        className="inline-flex items-center hover:text-foreground dark:hover:text-white"
        aria-label="Portal home"
      >
        <Home className="h-3.5 w-3.5" />
      </Link>
      {segments.map((seg, idx) => {
        const href = '/' + segments.slice(0, idx + 1).join('/');
        const isLast = idx === segments.length - 1;
        const label =
          LABEL_MAP[seg] ?? (seg.length > 14 ? `${seg.slice(0, 8)}…` : seg.replace(/-/g, ' '));
        return (
          <span key={href} className="inline-flex items-center gap-1.5">
            <ChevronRight className="h-3 w-3 text-slate-300 dark:text-slate-600" />
            {isLast ? (
              <span className="font-semibold capitalize text-foreground">
                {label}
              </span>
            ) : (
              <Link
                href={href}
                className="capitalize transition hover:text-foreground dark:hover:text-white"
              >
                {label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
