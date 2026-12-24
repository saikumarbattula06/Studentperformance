'use client';

import { ArrowLeft, GraduationCap, Loader2, Mail } from 'lucide-react';
import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface ForgotResponse {
  ok: boolean;
  message: string;
  devResetUrl?: string;
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ForgotResponse | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch<ForgotResponse>('/api/auth/forgot-password', {
        method: 'POST',
        body: { email: email.trim() },
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to process your request right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-brand-50/40 to-slate-100 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 inline-flex rounded-2xl bg-brand-600 p-3 text-white shadow-sm">
            <GraduationCap className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">LearnPulse</h1>
          <p className="mt-1 text-sm text-slate-600">Reset your account password</p>
        </div>

        <div className="card p-6 sm:p-8">
          <h2 className="text-lg font-semibold text-slate-900">Forgot your password?</h2>
          <p className="mt-1 text-sm text-slate-500">
            Enter your account email and we&apos;ll generate a password reset link (valid for 1 hour).
          </p>

          {error && (
            <div className="mt-4">
              <NoticeBanner tone="error" message={error} onClose={() => setError(null)} />
            </div>
          )}

          {result && (
            <div className="mt-4 space-y-3">
              <NoticeBanner tone="success" message={result.message} />
              {result.devResetUrl && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <p className="font-semibold">Development mode (no email provider configured)</p>
                  <p className="mt-1">Use this link to reset your password:</p>
                  <a
                    href={result.devResetUrl}
                    className="mt-1.5 inline-block break-all font-medium text-brand-700 underline"
                  >
                    {result.devResetUrl}
                  </a>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
                  placeholder="you@example.com"
                  className="input pl-9"
                />
              </div>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Generating link...' : 'Send reset link'}
            </button>
          </form>

          <div className="mt-5 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
