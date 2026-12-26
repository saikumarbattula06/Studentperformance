import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  Layers,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { DashboardPreview } from '@/components/public/DashboardPreview';
import { InteractiveAiShowcase } from '@/components/public/InteractiveAiShowcase';
import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicNavbar } from '@/components/public/PublicNavbar';
import { FadeIn } from '@/components/ui/MotionPrimitives';

const FEATURES = [
  {
    icon: Sparkles,
    title: 'AI Question Generation',
    desc: 'Generate validated MCQs from course topics and uploaded PDF, DOCX, PPTX, or TXT files—always saved as DRAFT for faculty approval.',
  },
  {
    icon: ClipboardCheck,
    title: 'Smart Assessments',
    desc: 'Server-authoritative timers, autosaving, transactional submission, immutable exam snapshots, and strict result release controls.',
  },
  {
    icon: BarChart3,
    title: 'Student Performance Analytics',
    desc: 'Interactive Recharts dashboards showing score trends, topic accuracy, weak-topic detection, and explainable at-risk indicators.',
  },
  {
    icon: CalendarClock,
    title: 'Personalized Study Planner',
    desc: 'Weekly study plans grounded in released assessment scores and course materials without sending student PII to AI providers.',
  },
  {
    icon: Layers,
    title: 'Learning Recommendations',
    desc: 'Adaptive practice sets and targeted material suggestions for topics scoring below 50%, completely separate from official grades.',
  },
  {
    icon: BookOpen,
    title: 'Course Management',
    desc: 'Structured institutions, departments, academic years, semesters, course ownership, enrollments, and formula-safe reports.',
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <PublicNavbar />

      <main>
        {/* HERO */}
        <section className="relative overflow-hidden border-b border-border bg-card">
          <div className="pointer-events-none absolute inset-0 bg-grid-arctic bg-[size:40px_40px] opacity-70 dark:bg-grid-arctic-dark" />
          <div className="pointer-events-none absolute -top-24 right-1/4 h-72 w-72 rounded-full bg-accent/15 blur-3xl" />
          <div className="pointer-events-none absolute bottom-0 left-1/4 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />

          <div className="relative mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:px-8">
            <FadeIn className="mx-auto max-w-3xl text-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3.5 py-1 text-xs font-semibold text-primary">
                EduIntelligence AI · Academic Learning Platform
              </span>
              <h1 className="mt-5 text-4xl font-bold tracking-tight text-foreground sm:text-5xl lg:text-6xl">
                Smarter Learning.{' '}
                <span className="text-gradient">Better Academic Outcomes.</span>
              </h1>
              <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                An intelligent learning platform that helps institutions manage courses,
                assessments, and student performance in one place.
              </p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link href="/signup" className="btn-primary w-full px-6 py-2.5 sm:w-auto">
                  Get Started
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/features" className="btn-secondary w-full px-6 py-2.5 sm:w-auto">
                  Explore Features
                </Link>
              </div>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-muted-foreground">
                <Link href="/login" className="hover:text-primary">
                  Student Login
                </Link>
                <Link href="/instructor/login" className="hover:text-primary">
                  Instructor Login
                </Link>
                <Link href="/admin/login" className="hover:text-primary">
                  Admin Login
                </Link>
              </div>
            </FadeIn>

            <FadeIn delay={0.1} className="mx-auto mt-12 max-w-5xl">
              <DashboardPreview />
            </FadeIn>
          </div>
        </section>

        {/* FEATURES */}
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <FadeIn className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              Core Capabilities
            </p>
            <h2 className="mt-2 text-3xl font-bold text-foreground">
              Designed for Everyday Academic Work
            </h2>
            <p className="mt-2.5 text-sm text-muted-foreground sm:text-base">
              Clean, reliable tools backed by PostgreSQL, role-based security, and human-reviewed AI.
            </p>
          </FadeIn>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="card-hover p-6">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-surface-subtle text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-foreground">{f.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section className="border-y border-border bg-card py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <FadeIn className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                How It Works
              </p>
              <h2 className="mt-2 text-3xl font-bold text-foreground">
                Three Connected Roles, One Clear Workflow
              </h2>
            </FadeIn>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {[
                {
                  icon: ShieldCheck,
                  step: '01',
                  role: 'Administrators',
                  title: 'Configure the Institution',
                  desc: 'Set up institutions, departments, semesters, user accounts, course assignments, and enrollments with audit logging.',
                },
                {
                  icon: Upload,
                  step: '02',
                  role: 'Instructors',
                  title: 'Author & Publish Assessments',
                  desc: 'Upload materials, review AI-generated DRAFT questions, build exams from approved items, and release results when ready.',
                },
                {
                  icon: GraduationCap,
                  step: '03',
                  role: 'Students',
                  title: 'Learn, Practice & Improve',
                  desc: 'Complete timed exams, practice weak topics adaptively, consult course-scoped AI tutoring, and track steady progress.',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.step} className="rounded-xl border border-border bg-background p-6">
                    <div className="flex items-center justify-between">
                      <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="text-xs font-bold tracking-widest text-muted-foreground">
                        STEP {item.step}
                      </span>
                    </div>
                    <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-primary">
                      {item.role}
                    </p>
                    <h3 className="mt-1 text-lg font-bold text-foreground">{item.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* INTERACTIVE AI SHOWCASE */}
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <FadeIn className="mx-auto mb-10 max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              AI Capabilities
            </p>
            <h2 className="mt-2 text-3xl font-bold text-foreground">
              Guardrailed Intelligence You Can Inspect
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Interactive previews below use clearly labeled sample demonstration content.
            </p>
          </FadeIn>
          <InteractiveAiShowcase />
        </section>

        {/* INTEGRITY SUMMARY + CTA */}
        <section className="border-t border-border bg-card py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid items-center gap-8 rounded-2xl border border-border bg-surface-subtle p-8 lg:grid-cols-2 lg:p-10">
              <div>
                <h2 className="text-2xl font-bold text-foreground sm:text-3xl">
                  Built for Academic Reliability &amp; Clarity
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  Every workflow respects role boundaries, server-controlled timers, and strict
                  separation between practice activities and official grades.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Link href="/signup" className="btn-primary">
                    Create Student Account
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link href="/contact" className="btn-secondary">
                    Contact Us
                  </Link>
                </div>
              </div>
              <ul className="space-y-3 text-sm text-foreground">
                {[
                  'HttpOnly JWT cookies with session revocation support',
                  'Draft-first AI question and explanation approvals',
                  'Public registration restricted strictly to Student accounts',
                  'Formula-safe CSV and PDF reports from live database records',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
