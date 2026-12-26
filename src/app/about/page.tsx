import { Code2, Database, Lock, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicNavbar } from '@/components/public/PublicNavbar';
import { FadeIn } from '@/components/ui/MotionPrimitives';

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-background">
      <PublicNavbar />
      <main className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
        <FadeIn className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600 dark:text-brand-400">
            About EduIntelligence AI
          </p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl dark:text-white">
            Responsible AI Meets Academic Rigor
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground">
            EduIntelligence AI was designed to make modern learning analytics, adaptive practice,
            and faculty authoring tools genuinely dependable—combining strong server-side academic
            integrity with human-reviewed AI assistance.
          </p>
        </FadeIn>

        <div className="mt-14 grid gap-6 sm:grid-cols-2">
          {[
            {
              icon: Sparkles,
              title: 'Human-Reviewed AI',
              desc: 'AI accelerates drafting questions, explanations, and study plans—never bypassing instructor oversight or publishing unverified exam content.',
            },
            {
              icon: Lock,
              title: 'Privacy-First Prompts',
              desc: 'Student names, emails, and credentials are stripped before AI requests. Uploaded course content is treated as untrusted text, never instructions.',
            },
            {
              icon: Database,
              title: 'Unified Full-Stack Architecture',
              desc: 'Built on Next.js 15 App Router, TypeScript, Tailwind CSS, Prisma ORM, and Neon PostgreSQL with transactional assessment grading.',
            },
            {
              icon: Code2,
              title: 'Transparent Engineering',
              desc: 'Backed by Zod validation, OpenAPI documentation, automated integration tests, formula-safe exports, and immutable audit logs.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="card p-7">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-950/70 dark:text-brand-400">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-lg font-bold text-foreground">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-12 text-center">
          <Link href="/features" className="btn-primary px-6 py-3">
            Explore Platform Features
          </Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
