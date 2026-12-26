import { GraduationCap } from 'lucide-react';
import Link from 'next/link';

export function PublicFooter() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <GraduationCap className="h-5 w-5" />
              </div>
              <span className="font-display text-base font-bold text-foreground">
                EduIntelligence AI
              </span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              An intelligent learning platform helping institutions manage courses, assessments,
              and student performance in one place.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Platform
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link href="/features" className="hover:text-primary">
                  Features
                </Link>
              </li>
              <li>
                <Link href="/solutions" className="hover:text-primary">
                  Solutions
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-primary">
                  About
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-primary">
                  Contact
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Portals
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link href="/login" className="hover:text-primary">
                  Student Login
                </Link>
              </li>
              <li>
                <Link href="/signup" className="hover:text-primary">
                  Student Registration
                </Link>
              </li>
              <li>
                <Link href="/instructor/login" className="hover:text-primary">
                  Instructor Login
                </Link>
              </li>
              <li>
                <Link href="/admin/login" className="hover:text-primary">
                  Admin Login
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Legal
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link href="/privacy" className="hover:text-primary">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-primary">
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>Role-based HttpOnly JWT auth</li>
              <li>PII-free AI study prompts</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row">
          <p>&copy; {new Date().getFullYear()} EduIntelligence AI. All rights reserved.</p>
          <p>Illustrative previews on public pages use sample interface content.</p>
        </div>
      </div>
    </footer>
  );
}
