'use client';

import { motion } from 'framer-motion';
import { BarChart3, Bot, CalendarClock, FileQuestion } from 'lucide-react';
import { useState } from 'react';

type ShowcaseKey = 'assistant' | 'generator' | 'planner' | 'analytics';

const DEMOS: Record<
  ShowcaseKey,
  {
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge: string;
    title: string;
    description: string;
    promptLabel: string;
    promptText: string;
    outputLines: Array<{ tag: string; text: string }>;
  }
> = {
  assistant: {
    label: 'AI Learning Assistant',
    Icon: Bot,
    badge: 'Sample RAG Demo',
    title: 'Course-scoped answers grounded in uploaded lecture material',
    description:
      'Students only query courses they are enrolled in. Uploaded documents are chunked and treated strictly as untrusted data.',
    promptLabel: 'Example Student Prompt',
    promptText: 'Summarize how B-Tree indexing reduces disk reads from Week 4 notes.',
    outputLines: [
      { tag: 'Summary', text: 'B-Trees keep keys sorted in high-fanout pages, minimizing tree height and disk seeks.' },
      { tag: 'Source', text: 'Referenced: CS301_Week4_Indexing.pdf (Chunk 3)' },
      { tag: 'Follow-up', text: 'Compare B-Tree vs. Hash index lookup performance for range queries.' },
    ],
  },
  generator: {
    label: 'AI Question Generation',
    Icon: FileQuestion,
    badge: 'Draft-First Workflow',
    title: 'Generate validated MCQs directly from PDF, DOCX, PPTX, or TXT files',
    description:
      'Every generated item passes Zod validation and saves as DRAFT. Instructors must approve before publishing any assessment.',
    promptLabel: 'Example Instructor Config',
    promptText: 'Course: CS201 · Source: Graphs.pptx · Count: 5 · Difficulty: Medium',
    outputLines: [
      { tag: 'Status', text: 'DRAFT — Requires instructor approval before exam use' },
      { tag: 'Stem', text: 'Which traversal guarantees the shortest path in an unweighted graph?' },
      { tag: 'Safety', text: 'Duplicate similarity check runs automatically before saving.' },
    ],
  },
  planner: {
    label: 'Personalized Study Planner',
    Icon: CalendarClock,
    badge: 'PII-Free AI Prompts',
    title: 'Targeted study plans built from released scores and weak topics',
    description:
      'Names, emails, and credentials are never sent to external AI providers. Only anonymized topic metrics guide each plan.',
    promptLabel: 'Example Academic Signal',
    promptText: 'Weak topic (<50%): Dynamic Programming · Target score: 75%',
    outputLines: [
      { tag: 'Day 1', text: 'Revision · Review overlapping subproblems & memoization notes (30 min)' },
      { tag: 'Day 2', text: 'Practice · Complete 6 adaptive EASY→MEDIUM questions (25 min)' },
      { tag: 'Day 3', text: 'Goal · Re-test topic accuracy and verify improvement trend' },
    ],
  },
  analytics: {
    label: 'Performance Analytics',
    Icon: BarChart3,
    badge: 'Explainable Rules',
    title: 'Transparent academic metrics and explainable at-risk indicators',
    description:
      'Identify declining trends, missed assessments, and weak topics early using transparent database rules.',
    promptLabel: 'Example Evaluation Rule',
    promptText: 'Flag review if average released score < 50% or >= 2 uncompleted exams',
    outputLines: [
      { tag: 'Reason', text: 'Topic accuracy below 50% across 2 released assessments' },
      { tag: 'Action', text: 'Recommend targeted materials and adaptive practice set' },
      { tag: 'Policy', text: 'Indicators support mentoring; never treated as guaranteed outcomes.' },
    ],
  },
};

export function InteractiveAiShowcase() {
  const [selected, setSelected] = useState<ShowcaseKey>('assistant');
  const demo = DEMOS[selected];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="flex flex-col gap-2 lg:col-span-4">
        {(Object.keys(DEMOS) as ShowcaseKey[]).map((key) => {
          const item = DEMOS[key];
          const Icon = item.Icon;
          const active = selected === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setSelected(key)}
              className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                active
                  ? 'border-accent bg-surface-subtle'
                  : 'border-border bg-card hover:bg-surface-hover'
              }`}
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-surface-subtle text-primary'
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-foreground">{item.label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{item.badge}</p>
              </div>
            </button>
          );
        })}
      </div>

      <motion.div
        key={selected}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="card p-6 sm:p-7 lg:col-span-8"
      >
        <span className="inline-flex rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-semibold text-primary">
          {demo.badge} · Sample Demonstration
        </span>
        <h3 className="mt-4 text-xl font-bold text-foreground">{demo.title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{demo.description}</p>

        <div className="mt-5 rounded-lg border border-border bg-background p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {demo.promptLabel}
          </p>
          <p className="mt-1 font-mono text-xs text-foreground sm:text-sm">{demo.promptText}</p>
        </div>

        <div className="mt-4 space-y-2">
          {demo.outputLines.map((line) => (
            <div
              key={line.tag}
              className="flex flex-col gap-1.5 rounded-lg border border-border bg-background px-4 py-3 sm:flex-row sm:items-center sm:gap-3"
            >
              <span className="inline-flex w-fit shrink-0 rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-primary">
                {line.tag}
              </span>
              <span className="text-sm text-foreground">{line.text}</span>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
