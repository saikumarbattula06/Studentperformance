'use client';

import { CheckCircle2, Mail, MessageSquare, ShieldCheck } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicNavbar } from '@/components/public/PublicNavbar';
import { FadeIn } from '@/components/ui/MotionPrimitives';
import { useToast } from '@/components/ui/ToastProvider';

export default function ContactPage() {
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('Educator / Instructor');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || message.trim().length < 10) {
      toast.error('Incomplete form', 'Please complete all fields (message at least 10 characters).');
      return;
    }
    setSubmitted(true);
    toast.success('Inquiry drafted', 'Your message summary is ready below.');
  };

  return (
    <div className="min-h-screen bg-background">
      <PublicNavbar />
      <main className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
        <FadeIn className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600 dark:text-brand-400">
            Contact
          </p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl dark:text-white">
            Get in Touch With EduIntelligence AI
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm text-muted-foreground sm:text-base dark:text-[#A8C3C7]">
            Questions about institutional onboarding, faculty access, or platform architecture?
            Reach out using the form below.
          </p>
        </FadeIn>

        <div className="mt-12 grid gap-8 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-2">
            <div className="card p-5">
              <Mail className="h-5 w-5 text-brand-600 dark:text-brand-400" />
              <h2 className="mt-3 text-sm font-bold text-foreground">
                Account Provisioning
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Students can self-register at /signup. Instructor and Admin accounts are created by
                your institution&apos;s administrator.
              </p>
            </div>
            <div className="card p-5">
              <ShieldCheck className="h-5 w-5 text-brand-600 dark:text-brand-400" />
              <h2 className="mt-3 text-sm font-bold text-foreground">
                Security Notice
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Never submit passwords, API keys, or sensitive student records in contact forms.
              </p>
            </div>
            <div className="card p-5">
              <MessageSquare className="h-5 w-5 text-brand-600 dark:text-brand-400" />
              <h2 className="mt-3 text-sm font-bold text-foreground">
                Demo Note
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                This form validates client-side and confirms submission locally (no outbound email
                relay is configured in this environment).
              </p>
            </div>
          </div>

          <div className="card p-6 sm:p-8 lg:col-span-3">
            {submitted ? (
              <div className="py-10 text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <h2 className="text-xl font-bold text-foreground">
                  Thanks, {name}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Your inquiry from <span className="font-medium">{email}</span> ({role}) has been
                  validated locally. Connect your preferred email provider (e.g., Resend) to deliver
                  messages in production.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setMessage('');
                  }}
                  className="btn-secondary mt-6"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="c-name" className="label">
                      Full Name
                    </label>
                    <input
                      id="c-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      className="input"
                    />
                  </div>
                  <div>
                    <label htmlFor="c-email" className="label">
                      Email Address
                    </label>
                    <input
                      id="c-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@institution.edu"
                      className="input"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="c-role" className="label">
                    I am contacting as
                  </label>
                  <select
                    id="c-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="input"
                  >
                    <option>Educator / Instructor</option>
                    <option>Institution Administrator</option>
                    <option>Student</option>
                    <option>Evaluator / Reviewer</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="c-message" className="label">
                    Message
                  </label>
                  <textarea
                    id="c-message"
                    required
                    minLength={10}
                    rows={5}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="How can we help?"
                    className="input resize-y"
                  />
                </div>
                <button type="submit" className="btn-primary w-full py-2.5">
                  Submit Inquiry
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
