'use client';

import { motion } from 'framer-motion';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { NoticeBanner } from '@/components/States';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useToast } from '@/components/ui/ToastProvider';
import { ApiError } from '@/lib/api';
import { getRoleHome, type Role } from '@/lib/types';

interface PortalConfig {
  badge: string;
  headline: string;
  tagline: string;
  formTitle: string;
  formSubtitle: string;
  emailPlaceholder: string;
  allowSignup: boolean;
  highlights: string[];
  Icon: React.ComponentType<{ className?: string }>;
}

const PORTAL_CONFIG: Record<Role, PortalConfig> = {
  STUDENT: {
    badge: 'Student Portal',
    headline: 'Focused Learning & Clear Progress',
    tagline:
      'Access enrolled courses, timed assessments, adaptive practice tests, study plans, and your course-scoped AI learning assistant.',
    formTitle: 'Welcome back',
    formSubtitle: 'Sign in with your student account to continue learning.',
    emailPlaceholder: 'student@university.edu',
    allowSignup: true,
    highlights: [
      'Adaptive practice kept separate from graded exams',
      'PII-free personalized weekly study planner',
      'Course-scoped AI assistant with source citations',
    ],
    Icon: GraduationCap,
  },
  INSTRUCTOR: {
    badge: 'Instructor Portal',
    headline: 'Course Authoring & Student Analytics',
    tagline:
      'Upload lecture materials, manage your versioned question bank, review DRAFT AI questions, and monitor course progress.',
    formTitle: 'Instructor sign in',
    formSubtitle: 'Sign in to manage your courses, question bank, exams, and analytics.',
    emailPlaceholder: 'instructor@university.edu',
    allowSignup: false,
    highlights: [
      'Draft-first AI question & explanation approvals',
      'Duplicate detection and immutable exam snapshots',
      'Explainable at-risk indicators & course reports',
    ],
    Icon: BookOpen,
  },
  ADMIN: {
    badge: 'Admin Portal',
    headline: 'Centralized Academic Governance',
    tagline:
      'Administer institutions, departments, academic years, user roles, bulk CSV imports, audit logs, and platform reports.',
    formTitle: 'Administrator sign in',
    formSubtitle: 'Restricted access for authorized platform administrators.',
    emailPlaceholder: 'admin@university.edu',
    allowSignup: false,
    highlights: [
      'Server-enforced RBAC across all API endpoints',
      'Immutable AuditLog for critical operations',
      'Formula-safe CSV & PDF institutional exports',
    ],
    Icon: ShieldCheck,
  },
};

export function PortalLoginForm({ portalRole }: { portalRole: Role }) {
  const { user, loading, login } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const config = PORTAL_CONFIG[portalRole];
  const Icon = config.Icon;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) {
      router.replace(getRoleHome(user.role));
    }
  }, [user, loading, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const authenticatedUser = await login(email.trim(), password, portalRole);
      toast.success(`Signed in as ${authenticatedUser.name}`);
      router.replace(getRoleHome(authenticatedUser.role));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to sign in right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const otherPortals = (
    [
      { role: 'STUDENT', href: '/login', label: 'Student Login' },
      { role: 'INSTRUCTOR', href: '/instructor/login', label: 'Instructor Login' },
      { role: 'ADMIN', href: '/admin/login', label: 'Admin Login' },
    ] as Array<{ role: Role; href: string; label: string }>
  ).filter((p) => p.role !== portalRole);

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      {/* Left Arctic Teal Brand Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#12343B] p-12 text-[#EAF5F5] lg:flex">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#43BFC7]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-[#176B72]/35 blur-3xl" />

        <div className="relative flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#43BFC7] text-[#0B1D22]">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-white">EduIntelligence AI</span>
          </Link>
          <span className="rounded-full border border-[#43BFC7]/30 bg-[#176B72]/50 px-3 py-1 text-xs font-semibold text-[#A8E5E8]">
            {config.badge}
          </span>
        </div>

        <div className="relative max-w-md">
          <div className="mb-6 inline-flex h-14 w-14 items-center justify-center rounded-xl border border-[#43BFC7]/25 bg-[#176B72]/50 text-[#A8E5E8]">
            <Icon className="h-7 w-7" />
          </div>
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl">
            {config.headline}
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[#A8C3C7]">{config.tagline}</p>

          <ul className="mt-8 space-y-3 text-sm text-[#EAF5F5]">
            {config.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#43BFC7]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-[#A8C3C7]/80">
          Sessions are protected with HttpOnly JWT cookies and server-side role checks.
        </p>
      </div>

      {/* Right Form Panel */}
      <div className="flex flex-col justify-between px-4 py-8 sm:px-8 lg:px-14">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to home
          </Link>
          <ThemeToggle />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="mx-auto my-8 w-full max-w-md"
        >
          <div className="mb-5 lg:hidden">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-semibold text-primary">
              <Icon className="h-3.5 w-3.5" />
              {config.badge}
            </span>
          </div>

          <div className="card p-7 shadow-soft sm:p-8">
            <h2 className="text-2xl font-bold text-foreground">{config.formTitle}</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">{config.formSubtitle}</p>

            {error && (
              <div className="mt-5">
                <NoticeBanner tone="error" message={error} onClose={() => setError(null)} />
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="email" className="label">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={config.emailPlaceholder}
                    className="input pl-10"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="password" className="label mb-0">
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="input pl-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? 'Signing in...' : `Sign in to ${config.badge}`}
              </button>
            </form>

            {config.allowSignup && (
              <p className="mt-5 text-center text-sm text-muted-foreground">
                New student?{' '}
                <Link href="/signup" className="font-semibold text-primary hover:underline">
                  Create an account
                </Link>
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
              {otherPortals.map((p) => (
                <Link key={p.href} href={p.href} className="font-medium text-primary hover:underline">
                  {p.label}
                </Link>
              ))}
            </div>
          </div>
        </motion.div>

        <p className="text-center text-xs text-muted-foreground">
          EduIntelligence AI · Secure Academic Platform
        </p>
      </div>
    </div>
  );
}
