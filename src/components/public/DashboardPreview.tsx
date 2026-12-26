'use client';

import { motion } from 'framer-motion';
import {
  Activity,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  Layers,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';

type PreviewTab = 'student' | 'instructor' | 'admin';

const TAB_CONFIG: Record<
  PreviewTab,
  {
    label: string;
    subtitle: string;
    Icon: React.ComponentType<{ className?: string }>;
    metrics: Array<{ label: string; value: string; hint: string }>;
    bars: Array<{ label: string; pct: number; color: string }>;
    listTitle: string;
    items: Array<{ title: string; meta: string; status: string }>;
  }
> = {
  student: {
    label: 'Student Dashboard',
    subtitle: 'Illustrative interface preview · Sample values',
    Icon: Award,
    metrics: [
      { label: 'Course Progress', value: '74%', hint: 'Sample value' },
      { label: 'Study Streak', value: '9 days', hint: 'Sample value' },
      { label: 'Practice Accuracy', value: '82%', hint: 'Adaptive mode' },
      { label: 'Pending Tasks', value: '3 items', hint: 'Weekly plan' },
    ],
    bars: [
      { label: 'Trees & Graphs', pct: 86, color: 'bg-[#176B72] dark:bg-[#43BFC7]' },
      { label: 'Dynamic Programming', pct: 48, color: 'bg-amber-50 dark:bg-amber-950/400' },
      { label: 'SQL Indexing', pct: 79, color: 'bg-[#43BFC7] dark:bg-[#65D4D9]' },
      { label: 'Neural Backprop', pct: 64, color: 'bg-[#2A9AA2] dark:bg-[#A8E5E8]' },
    ],
    listTitle: 'Recommended Next Steps',
    items: [
      { title: 'Review Dynamic Programming memoization notes', meta: 'Weak topic (<50%)', status: 'High' },
      { title: 'Complete 8-question adaptive practice set', meta: 'CS201 · Medium', status: 'Suggested' },
      { title: 'Prepare for Midterm Practice Review', meta: 'Scheduled exam', status: 'Upcoming' },
    ],
  },
  instructor: {
    label: 'Instructor Console',
    subtitle: 'Illustrative interface preview · Sample values',
    Icon: BookOpen,
    metrics: [
      { label: 'Active Courses', value: '4', hint: 'Sample value' },
      { label: 'Approved Questions', value: '128', hint: 'Versioned bank' },
      { label: 'Drafts to Review', value: '11', hint: 'AI-generated' },
      { label: 'At-Risk Indicators', value: '5', hint: 'Rule-based' },
    ],
    bars: [
      { label: 'Quiz 1 · CS201', pct: 81, color: 'bg-[#176B72] dark:bg-[#43BFC7]' },
      { label: 'Quiz 2 · CS301', pct: 72, color: 'bg-[#2A9AA2] dark:bg-[#65D4D9]' },
      { label: 'Lab Check · AI401', pct: 67, color: 'bg-[#43BFC7] dark:bg-[#A8E5E8]' },
      { label: 'Unit Exam · CS201', pct: 76, color: 'bg-[#12343B] dark:bg-[#2A9AA2]' },
    ],
    listTitle: 'Faculty Workflows',
    items: [
      { title: 'Approve 6 AI-generated MCQs from Lecture 4 PDF', meta: 'Saved as DRAFT', status: 'Review' },
      { title: 'Approve draft explanations for Unit 2 Exam', meta: 'Hidden until release', status: 'Pending' },
      { title: 'Generate balanced 20-mark assessment paper', meta: 'Easy / Medium / Hard', status: 'Ready' },
    ],
  },
  admin: {
    label: 'Admin Governance',
    subtitle: 'Illustrative interface preview · Sample values',
    Icon: ShieldCheck,
    metrics: [
      { label: 'Institutions', value: '2', hint: 'Sample value' },
      { label: 'Departments', value: '6', hint: 'Sample value' },
      { label: 'Active Courses', value: '18', hint: 'Cross-department' },
      { label: 'Audit Events', value: 'Live', hint: 'Tracked actions' },
    ],
    bars: [
      { label: 'Computer Science', pct: 88, color: 'bg-[#176B72] dark:bg-[#43BFC7]' },
      { label: 'Data Science', pct: 77, color: 'bg-[#2A9AA2] dark:bg-[#65D4D9]' },
      { label: 'AI & Systems', pct: 82, color: 'bg-[#43BFC7] dark:bg-[#A8E5E8]' },
      { label: 'Core Engineering', pct: 69, color: 'bg-[#527078] dark:bg-[#A8C3C7]' },
    ],
    listTitle: 'Governance & Reporting',
    items: [
      { title: 'Export semester performance summary (CSV / PDF)', meta: 'Formula-safe export', status: 'Available' },
      { title: 'Bulk onboard faculty accounts via validated CSV', meta: 'Admin-only control', status: 'Protected' },
      { title: 'Monitor course & assessment audit trail', meta: 'Immutable AuditLog', status: 'Active' },
    ],
  },
};

export function DashboardPreview() {
  const [active, setActive] = useState<PreviewTab>('student');
  const current = TAB_CONFIG[active];

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-table px-4 py-3">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-border" />
          <span className="h-2.5 w-2.5 rounded-full bg-accent/60" />
          <span className="h-2.5 w-2.5 rounded-full bg-primary/70" />
          <span className="ml-2 text-xs font-medium text-muted-foreground">
            EduIntelligence AI · Workspace Preview
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1">
          {(['student', 'instructor', 'admin'] as PreviewTab[]).map((tab) => {
            const Icon = TAB_CONFIG[tab].Icon;
            const isSelected = active === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActive(tab)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  isSelected
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="capitalize">{tab}</span>
              </button>
            );
          })}
        </div>
      </div>

      <motion.div
        key={active}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="p-5 sm:p-6"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-foreground">{current.label}</p>
            <p className="text-xs text-muted-foreground">{current.subtitle}</p>
          </div>
          <span className="rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-primary">
            Sample Preview
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {current.metrics.map((m) => (
            <div key={m.label} className="rounded-xl border border-border bg-background p-3.5">
              <p className="text-[11px] font-medium text-muted-foreground">{m.label}</p>
              <p className="mt-1 text-xl font-bold text-foreground">{m.value}</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">{m.hint}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-background p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-foreground">
              <TrendingUp className="h-3.5 w-3.5 text-primary" />
              Sample Performance Breakdown
            </div>
            <div className="space-y-3">
              {current.bars.map((bar) => (
                <div key={bar.label}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-muted-foreground">{bar.label}</span>
                    <span className="font-semibold text-foreground">{bar.pct}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-subtle">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${bar.pct}%` }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      className={`h-full rounded-full ${bar.color}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-foreground">
              {active === 'student' ? (
                <Activity className="h-3.5 w-3.5 text-primary" />
              ) : active === 'instructor' ? (
                <Layers className="h-3.5 w-3.5 text-primary" />
              ) : (
                <Building2 className="h-3.5 w-3.5 text-primary" />
              )}
              {current.listTitle}
            </div>
            <div className="space-y-2">
              {current.items.map((item) => (
                <div
                  key={item.title}
                  className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5"
                >
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    <div>
                      <p className="text-xs font-semibold text-foreground">{item.title}</p>
                      <p className="text-[11px] text-muted-foreground">{item.meta}</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-primary">
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
