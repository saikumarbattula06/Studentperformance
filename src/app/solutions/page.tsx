import { ArrowRight, BookOpen, CheckCircle2, GraduationCap, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicNavbar } from '@/components/public/PublicNavbar';
import { FadeIn } from '@/components/ui/MotionPrimitives';

const SOLUTIONS = [
  {
    icon: GraduationCap,
    role: 'For Students',
    title: 'Personalized Mastery Without Guesswork',
    href: '/login',
    cta: 'Student Login',
    bullets: [
      'Enrolled courses with organized topics and lecture materials',
      'Server-timed assessments with autosave and protected grading',
      'Adaptive practice sessions separated from official grades',
      'Course-scoped RAG AI Learning Assistant with source context',
      'PII-free personalized study plans, streaks, badges, and certificates',
    ],
  },
  {
    icon: BookOpen,
    role: 'For Instructors',
    title: 'Streamlined Authoring & Early Intervention',
    href: '/instructor/login',
    cta: 'Instructor Login',
    bullets: [
      'PDF, DOCX, PPTX, and TXT upload with magic-byte validation',
      'Draft-first AI question generation and explanation approvals',
      'Versioned question bank with tagging, duplicate detection & CSV import',
      'Balanced exam paper generation with difficulty pool checks',
      'Course performance analytics and explainable at-risk indicators',
    ],
  },
  {
    icon: ShieldCheck,
    role: 'For Administrators',
    title: 'Centralized Academic Operations & Auditability',
    href: '/admin/login',
    cta: 'Admin Login',
    bullets: [
      'Multi-institution, department, academic year, and semester setup',
      'Role-enforced provisioning and bulk CSV onboarding',
      'Course assignment, enrollment control, and safe cascading deletion',
      'Immutable AuditLogs tracking sensitive administrative operations',
      'Institution-wide JSON, CSV (formula-safe), and PDF reporting',
    ],
  },
];

export default function SolutionsPage() {
  return (
    <div className="min-h-screen bg-background">
      <PublicNavbar />
      <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <FadeIn className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600 dark:text-brand-400">
            Solutions by Role
          </p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl dark:text-white">
            One Platform, Three Tailored Workspaces
          </h1>
          <p className="mt-4 text-base text-muted-foreground">
            Every portal is isolated with dedicated login URLs, backend RBAC checks, and focused
            navigation menus.
          </p>
        </FadeIn>

        <div className="mt-14 grid gap-8 lg:grid-cols-3">
          {SOLUTIONS.map((sol) => {
            const Icon = sol.icon;
            return (
              <div key={sol.role} className="card flex flex-col justify-between p-8">
                <div>
                  <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-950/70 dark:text-brand-400">
                    <Icon className="h-6 w-6" />
                  </div>
                  <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                    {sol.role}
                  </p>
                  <h2 className="mt-1 text-2xl font-bold text-foreground">
                    {sol.title}
                  </h2>
                  <ul className="mt-6 space-y-3 text-sm text-foreground">
                    {sol.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link href={sol.href} className="btn-primary mt-8 w-full">
                  {sol.cta}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            );
          })}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
