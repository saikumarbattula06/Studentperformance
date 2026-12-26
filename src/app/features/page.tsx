import {
  ArrowRight,
  Award,
  BarChart3,
  Bot,
  CalendarClock,
  FileSpreadsheet,
  FileText,
  Layers,
  ShieldCheck,
  Sparkles,
  Wand2,
  Zap,
} from 'lucide-react';
import Link from 'next/link';
import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicNavbar } from '@/components/public/PublicNavbar';
import { FadeIn } from '@/components/ui/MotionPrimitives';

const CAPABILITIES = [
  {
    icon: Layers,
    category: 'Assessment Authoring',
    title: 'Centralized Advanced Question Bank',
    desc: 'Multi-tag filtering, normalized exact & similarity duplicate detection, version history with restore, bulk CSV validation/import/export, random selection, and immutable published assessment snapshots.',
  },
  {
    icon: FileText,
    category: 'AI Document Intelligence',
    title: 'Document Upload & Extraction',
    desc: 'Upload PDF, DOCX, PPTX, or TXT files with magic-byte verification, automated text extraction, chunking for RAG retrieval, and one-click DRAFT MCQ generation.',
  },
  {
    icon: Sparkles,
    category: 'Human-in-the-Loop AI',
    title: 'AI Answer Explanations',
    desc: 'Generate structured explanations covering correct answers, key concepts, and study material pointers—held in DRAFT until approved and released with exam results.',
  },
  {
    icon: Zap,
    category: 'Adaptive Engine',
    title: 'Adaptive Practice Zone',
    desc: 'Adjusts difficulty automatically based on real student accuracy per topic while remaining completely isolated from official graded examinations.',
  },
  {
    icon: CalendarClock,
    category: 'Guided Learning',
    title: 'PII-Free AI Study Planner',
    desc: 'Builds daily and weekly study plans, weak-topic priorities, and revision goals grounded in released scores without ever transmitting personal identifiers.',
  },
  {
    icon: Bot,
    category: 'Course-Scoped RAG',
    title: 'AI Learning Assistant',
    desc: 'Answers student questions strictly from authorized enrolled-course chunks, treating document text as untrusted data to resist prompt injection.',
  },
  {
    icon: Wand2,
    category: 'Examination Tools',
    title: 'Structured Exam Paper Generator',
    desc: 'Assemble randomized exams from approved question pools with live shortfall warnings across Easy, Medium, and Hard difficulty distributions.',
  },
  {
    icon: BarChart3,
    category: 'Performance Intelligence',
    title: 'Recharts Analytics & At-Risk Rules',
    desc: 'Interactive dashboards spanning student topic mastery, faculty course comparisons, and transparent, explainable at-risk academic indicators.',
  },
  {
    icon: Award,
    category: 'Engagement',
    title: 'Points, Streaks, Leaderboards & Certificates',
    desc: 'Idempotent point awards prevent duplicate farming, paired with daily streaks, achievement badges, privacy-safe leaderboards, and downloadable PDF certificates.',
  },
  {
    icon: FileSpreadsheet,
    category: 'Reporting',
    title: 'Formula-Safe CSV & PDF Exports',
    desc: 'Role-scoped database reports with date and course filtering, CWE-1236 formula neutralization for CSV exports, and formatted PDF generation.',
  },
  {
    icon: ShieldCheck,
    category: 'Security & Governance',
    title: 'Multi-Institution Administration',
    desc: 'Institutions, departments, academic years, semesters, bulk user CSV onboarding, immutable AuditLogs, and instant JWT session revocation.',
  },
];

export default function FeaturesPage() {
  return (
    <div className="min-h-screen bg-background">
      <PublicNavbar />
      <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <FadeIn className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600 dark:text-brand-400">
            Platform Capabilities
          </p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl dark:text-white">
            Engineered for Academic Depth &amp; Reliability
          </h1>
          <p className="mt-4 text-base text-muted-foreground">
            Every module in EduIntelligence AI connects directly to PostgreSQL through validated
            REST APIs—with server-side authorization and zero placeholder workflows.
          </p>
        </FadeIn>

        <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.title} className="card-hover flex flex-col p-6">
                <div className="flex items-center justify-between">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-950/70 dark:text-brand-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground dark:bg-slate-800 dark:text-[#EAF5F5]">
                    {c.category}
                  </span>
                </div>
                <h2 className="mt-4 text-lg font-bold text-foreground">{c.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {c.desc}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-16 flex flex-col items-center justify-center gap-3 text-center sm:flex-row">
          <Link href="/signup" className="btn-primary px-6 py-3">
            Start as a Student
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link href="/solutions" className="btn-secondary px-6 py-3">
            Explore Role Solutions
          </Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
