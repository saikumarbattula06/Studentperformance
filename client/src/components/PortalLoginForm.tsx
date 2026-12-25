'use client';

import {
  BookOpen,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { NoticeBanner } from '@/components/States';
import { ApiError } from '@/lib/api';
import { getRoleHome, type Role } from '@/lib/types';

interface PortalConfig {
  badge: string;
  title: string;
  subtitle: string;
  formTitle: string;
  formSubtitle: string;
  emailPlaceholder: string;
  allowSignup: boolean;
  gradientClass: string;
  iconBgClass: string;
  buttonClass: string;
  accentTextClass: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const PORTAL_CONFIG: Record<Role, PortalConfig> = {
  STUDENT: {
    badge: 'Student Portal',
    title: 'LearnPulse',
    subtitle: 'Student Learning & Performance Analytics Platform',
    formTitle: 'Sign in as a Student',
    formSubtitle: 'Access your courses, study materials, timed assessments, and personalized recommendations.',
    emailPlaceholder: 'student@learnpulse.test',
    allowSignup: true,
    gradientClass: 'from-slate-100 via-brand-50/50 to-slate-100',
    iconBgClass: 'bg-brand-600 text-white',
    buttonClass: 'btn-primary w-full py-2.5',
    accentTextClass: 'text-brand-600 hover:text-brand-700',
    Icon: GraduationCap,
  },
  INSTRUCTOR: {
    badge: 'Instructor Portal',
    title: 'LearnPulse Faculty',
    subtitle: 'Teaching, Assessments & Student Analytics Console',
    formTitle: 'Instructor Sign In',
    formSubtitle: 'Manage your courses, materials, AI-generated question bank, assessments, and course reports.',
    emailPlaceholder: 'instructor@learnpulse.test',
    allowSignup: false,
    gradientClass: 'from-slate-900 via-indigo-950 to-slate-900',
    iconBgClass: 'bg-indigo-500 text-white ring-4 ring-indigo-400/20',
    buttonClass:
      'inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50',
    accentTextClass: 'text-indigo-600 hover:text-indigo-700',
    Icon: BookOpen,
  },
  ADMIN: {
    badge: 'Admin Portal',
    title: 'LearnPulse Admin',
    subtitle: 'Institution Administration & Governance Console',
    formTitle: 'Administrator Sign In',
    formSubtitle: 'Restricted access for platform administrators managing users, courses, enrollments, and reports.',
    emailPlaceholder: 'admin@learnpulse.test',
    allowSignup: false,
    gradientClass: 'from-slate-950 via-purple-950 to-slate-900',
    iconBgClass: 'bg-purple-600 text-white ring-4 ring-purple-400/20',
    buttonClass:
      'inline-flex w-full items-center justify-center gap-2 rounded-lg bg-purple-700 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-purple-800 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50',
    accentTextClass: 'text-purple-700 hover:text-purple-800',
    Icon: ShieldCheck,
  },
};

export function PortalLoginForm({ portalRole }: { portalRole: Role }) {
  const { user, loading, login, signup } = useAuth();
  const router = useRouter();
  const config = PORTAL_CONFIG[portalRole];
  const isDark = portalRole !== 'STUDENT';
  const Icon = config.Icon;

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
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
    if (mode === 'signup' && name.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const authenticatedUser =
        mode === 'signup' && config.allowSignup
          ? await signup(name.trim(), email.trim(), password)
          : await login(email.trim(), password, portalRole);
      router.replace(getRoleHome(authenticatedUser.role));
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(
          mode === 'signup'
            ? 'Unable to create your account right now. Please try again.'
            : 'Unable to sign in right now. Please try again.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const otherPortals: Array<{ role: Role; href: string; label: string }> = [
    { role: 'STUDENT', href: '/login', label: 'Student Login' },
    { role: 'INSTRUCTOR', href: '/instructor/login', label: 'Instructor Login' },
    { role: 'ADMIN', href: '/admin/login', label: 'Admin Login' },
  ].filter((p) => p.role !== portalRole) as Array<{ role: Role; href: string; label: string }>;

  return (
    <div
      className={`flex min-h-screen items-center justify-center bg-gradient-to-br ${config.gradientClass} px-4 py-10`}
    >
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className={`mx-auto mb-3 inline-flex rounded-2xl p-3 shadow-sm ${config.iconBgClass}`}>
            <Icon className="h-7 w-7" />
          </div>
          <div className="mb-1.5">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
                isDark ? 'bg-white/10 text-indigo-100' : 'bg-brand-100 text-brand-700'
              }`}
            >
              {config.badge}
            </span>
          </div>
          <h1 className={`text-2xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
            {config.title}
          </h1>
          <p className={`mt-1 text-sm ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
            {config.subtitle}
          </p>
        </div>

        <div className="card p-6 shadow-xl sm:p-8">
          {config.allowSignup && (
            <div className="mb-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`rounded-md py-1.5 transition ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`rounded-md py-1.5 transition ${
                  mode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create account
              </button>
            </div>
          )}

          <h2 className="text-lg font-semibold text-slate-900">
            {mode === 'signup' ? 'Create a student account' : config.formTitle}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {mode === 'signup'
              ? 'Public signup creates a Student account. Instructor and Admin accounts are created by an Admin.'
              : config.formSubtitle}
          </p>

          {error && (
            <div className="mt-4">
              <NoticeBanner tone="error" message={error} onClose={() => setError(null)} />
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'signup' && config.allowSignup && (
              <div>
                <label htmlFor="name" className="label">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    id="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="input pl-9"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="email" className="label">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={config.emailPlaceholder}
                  className="input pl-9"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="password" className="label mb-0">
                  Password
                </label>
                {mode === 'login' && (
                  <Link
                    href="/forgot-password"
                    className={`text-xs font-medium hover:underline ${config.accentTextClass}`}
                  >
                    Forgot password?
                  </Link>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  required
                  minLength={mode === 'signup' ? 6 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                  className="input pl-9 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button type="submit" disabled={submitting} className={config.buttonClass}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'signup'
                ? submitting
                  ? 'Creating account...'
                  : 'Create student account'
                : submitting
                  ? 'Signing in...'
                  : `Sign in to ${config.badge}`}
            </button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-slate-100 pt-4 text-xs text-slate-500">
            {otherPortals.map((p) => (
              <Link key={p.href} href={p.href} className={`font-medium hover:underline ${config.accentTextClass}`}>
                {p.label}
              </Link>
            ))}
          </div>
        </div>

        <p className={`mt-6 text-center text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          Sessions are protected with httpOnly JWT cookies.
        </p>
      </div>
    </div>
  );
}
