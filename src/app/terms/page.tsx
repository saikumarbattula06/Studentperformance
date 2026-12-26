import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicNavbar } from '@/components/public/PublicNavbar';

export default function TermsPage() {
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
              Terms &amp; Conditions
            </h1>
            <p className="mt-2 text-xs text-muted-foreground">
              Usage terms governing EduIntelligence AI portals.
            </p>
          </div>
          <section className="space-y-2 text-sm leading-relaxed text-foreground">
            <h2 className="text-base font-bold text-foreground">
              1. Authorized Accounts &amp; Roles
            </h2>
            <p>
              Public registration creates Student accounts only. Attempting to bypass role
              boundaries, access unauthorized courses, or manipulate assessment submissions is
              prohibited and logged.
            </p>
          </section>
          <section className="space-y-2 text-sm leading-relaxed text-foreground">
            <h2 className="text-base font-bold text-foreground">
              2. Academic Integrity &amp; AI Assistance
            </h2>
            <p>
              AI-generated questions, explanations, and study plans are assistive tools. Faculty
              remain responsible for reviewing and approving content before releasing assessments.
              At-risk indicators are informational metrics and not guaranteed outcome predictions.
            </p>
          </section>
          <section className="space-y-2 text-sm leading-relaxed text-foreground">
            <h2 className="text-base font-bold text-foreground">
              3. Uploaded Materials
            </h2>
            <p>
              Only upload documents you are authorized to share for educational use. Uploaded files
              are validated for file type and magic bytes and processed exclusively within the
              assigned course scope.
            </p>
          </section>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
