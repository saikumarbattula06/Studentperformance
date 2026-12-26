import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicNavbar } from '@/components/public/PublicNavbar';

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <PublicNavbar />
      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="card space-y-6 p-8 sm:p-10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600 dark:text-brand-400">
              Legal
            </p>
            <h1 className="mt-2 text-3xl font-bold text-foreground">
              Privacy Policy
            </h1>
            <p className="mt-2 text-xs text-muted-foreground">
              Platform policy overview for EduIntelligence AI deployments.
            </p>
          </div>
          <section className="space-y-2 text-sm leading-relaxed text-foreground">
            <h2 className="text-base font-bold text-foreground">
              1. Data We Process
            </h2>
            <p>
              We store account details (name, email, hashed password, role), course enrollments,
              uploaded learning documents, practice history, assessment attempts, notifications,
              and audit events required to operate the LMS.
            </p>
          </section>
          <section className="space-y-2 text-sm leading-relaxed text-foreground">
            <h2 className="text-base font-bold text-foreground">
              2. AI Provider Data Minimization
            </h2>
            <p>
              Student names, email addresses, passwords, and unnecessary personal identifiers are
              never sent to external AI providers during study-plan generation or analytics
              requests. Course documents sent for extraction or RAG chat are scoped strictly to
              authorized enrollments.
            </p>
          </section>
          <section className="space-y-2 text-sm leading-relaxed text-foreground">
            <h2 className="text-base font-bold text-foreground">
              3. Session Security
            </h2>
            <p>
              Authentication uses signed JWTs stored in HttpOnly cookies. Users can invalidate
              active sessions via password reset or session revocation endpoints.
            </p>
          </section>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
