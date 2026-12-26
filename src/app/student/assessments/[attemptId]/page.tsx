'use client';

import { ArrowLeft, CheckCircle2, Clock, Loader2, Send, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/Badge';
import { ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { AttemptStatus } from '@/lib/types';

interface AttemptQuestion {
  id: string;
  orderIndex: number;
  marks: number;
  topic: { id: string; title: string };
  prompt: string;
  options: string[];
  selectedIndex: number | null;
  correctIndex?: number;
  explanation?: string;
  isCorrect?: boolean;
  marksAwarded?: number;
}

interface AttemptPayload {
  serverNow: string;
  attempt: {
    id: string;
    assessmentId: string;
    status: AttemptStatus;
    startedAt: string;
    expiresAt: string;
    submittedAt: string | null;
    score?: number | null;
    totalMarks?: number | null;
    percentage?: number | null;
    passed?: boolean | null;
  };
  assessment: {
    id: string;
    title: string;
    description: string;
    durationMinutes: number;
    passingMarks: number;
    resultsReleased: boolean;
    course: { id: string; code: string; title: string };
    questionCount: number;
  };
  questions: AttemptQuestion[];
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export default function StudentAttemptPage() {
  const params = useParams<{ attemptId: string }>();
  const attemptId = params?.attemptId ?? '';

  const [data, setData] = useState<AttemptPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [remainingMs, setRemainingMs] = useState<number>(0);
  const clockOffsetRef = useRef<number>(0);
  const autoSubmittedRef = useRef<boolean>(false);

  const loadAttempt = useCallback(async () => {
    setError(null);
    try {
      const payload = await apiFetch<AttemptPayload>(`/api/student/attempts/${attemptId}`);
      clockOffsetRef.current = new Date(payload.serverNow).getTime() - Date.now();
      setData(payload);
      setRemainingMs(
        Math.max(0, new Date(payload.attempt.expiresAt).getTime() - (Date.now() + clockOffsetRef.current))
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load attempt');
    } finally {
      setLoading(false);
    }
  }, [attemptId]);

  useEffect(() => {
    loadAttempt();
  }, [loadAttempt]);

  const submitAttempt = useCallback(
    async (isAuto = false) => {
      if (submitting || !data || data.attempt.status !== 'IN_PROGRESS') return;
      if (!isAuto && !confirm('Submit your assessment now? You cannot change answers after submission.')) {
        return;
      }
      setSubmitting(true);
      setSaveError(null);
      try {
        const res = await apiFetch<AttemptPayload>(`/api/student/attempts/${attemptId}/submit`, {
          method: 'POST',
        });
        clockOffsetRef.current = new Date(res.serverNow).getTime() - Date.now();
        setData(res);
      } catch (err) {
        setSaveError(err instanceof ApiError ? err.message : 'Could not submit assessment');
        await loadAttempt();
      } finally {
        setSubmitting(false);
      }
    },
    [attemptId, data, loadAttempt, submitting]
  );

  // Server-synced countdown timer
  useEffect(() => {
    if (!data || data.attempt.status !== 'IN_PROGRESS') return;
    const expiresMs = new Date(data.attempt.expiresAt).getTime();

    const tick = () => {
      const left = Math.max(0, expiresMs - (Date.now() + clockOffsetRef.current));
      setRemainingMs(left);
      if (left === 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        submitAttempt(true);
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [data, submitAttempt]);

  const handleSelectOption = async (questionId: string, selectedIndex: number) => {
    if (!data || data.attempt.status !== 'IN_PROGRESS') return;

    // Optimistic selection update
    setData((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((q) =>
              q.id === questionId ? { ...q, selectedIndex } : q
            ),
          }
        : prev
    );

    setSaveState('saving');
    setSaveError(null);
    try {
      await apiFetch(`/api/student/attempts/${attemptId}/answers`, {
        method: 'PUT',
        body: { questionId, selectedIndex },
      });
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      const message = err instanceof ApiError ? err.message : 'Failed to autosave answer';
      setSaveError(message);
      if (err instanceof ApiError && (err.code === 'ATTEMPT_EXPIRED' || err.code === 'ATTEMPT_CLOSED')) {
        await loadAttempt();
      }
    }
  };

  if (loading) return <LoadingState label="Loading assessment..." />;
  if (error || !data) return <ErrorState message={error || 'Attempt not found'} onRetry={loadAttempt} />;

  const { attempt, assessment, questions } = data;
  const isInProgress = attempt.status === 'IN_PROGRESS';
  const showResults = assessment.resultsReleased && !isInProgress;
  const answeredCount = questions.filter((q) => q.selectedIndex !== null).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            href={`/student/courses/${assessment.course.id}`}
            className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {assessment.course.code}
          </Link>
          <h1 className="text-2xl font-bold text-foreground">{assessment.title}</h1>
          {assessment.description && <p className="mt-1 text-sm text-muted-foreground">{assessment.description}</p>}
          <p className="mt-1 text-xs text-muted-foreground">
            {questions.length} questions · Pass: {assessment.passingMarks} marks
          </p>
        </div>

        {isInProgress && (
          <div className="card flex items-center gap-4 px-4 py-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Time Left</p>
              <p
                className={`font-mono text-xl font-bold ${
                  remainingMs < 60_000 ? 'text-red-700 dark:text-red-300' : 'text-foreground'
                }`}
              >
                <Clock className="mr-1 inline h-4 w-4 align-[-2px]" />
                {formatRemaining(remainingMs)}
              </p>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <p>
                {answeredCount}/{questions.length} answered
              </p>
              <p className="mt-0.5 font-medium">
                {saveState === 'saving' && 'Saving...'}
                {saveState === 'saved' && <span className="text-emerald-600">Saved</span>}
                {saveState === 'error' && <span className="text-red-700 dark:text-red-300">Save failed</span>}
              </p>
            </div>
          </div>
        )}
      </div>

      {saveError && (
        <NoticeBanner tone="error" message={saveError} onClose={() => setSaveError(null)} />
      )}

      {/* Submission summary */}
      {!isInProgress && !showResults && (
        <div className="card border-brand-200 bg-surface-subtle/60 p-5">
          <div className="flex items-center gap-2">
            <Badge tone={attempt.status === 'EXPIRED' ? 'red' : 'green'}>
              {attempt.status === 'EXPIRED' ? 'Time Expired — Finalized' : 'Submitted'}
            </Badge>
          </div>
          <h2 className="mt-2 text-lg font-semibold text-foreground">Your attempt has been recorded</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Scores and correct answers will appear here once your instructor releases the results.
          </p>
        </div>
      )}

      {showResults && (
        <div className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Badge tone={attempt.passed ? 'green' : 'red'}>
                {attempt.passed ? 'Passed' : 'Not Passed'}
              </Badge>
              <h2 className="mt-2 text-xl font-bold text-foreground">
                Score: {attempt.score} / {attempt.totalMarks} ({attempt.percentage}%)
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Status: {attempt.status} · Passing marks: {assessment.passingMarks}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Questions */}
      {(isInProgress || showResults) && (
        <div className="space-y-4">
          {questions.map((q, idx) => (
            <div key={q.id} className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-muted-foreground">Question {idx + 1}</span>
                  <Badge tone="slate">{q.topic.title}</Badge>
                </div>
                <div className="flex items-center gap-2">
                  {showResults && (
                    <Badge tone={q.isCorrect ? 'green' : 'red'}>
                      {q.isCorrect ? (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> +{q.marksAwarded}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <XCircle className="h-3 w-3" /> 0
                        </span>
                      )}
                    </Badge>
                  )}
                  <span className="text-muted-foreground">{q.marks} mark(s)</span>
                </div>
              </div>

              <p className="mt-3 text-sm font-medium text-foreground">{q.prompt}</p>

              <div className="mt-3 space-y-2">
                {q.options.map((opt, optIdx) => {
                  const isSelected = q.selectedIndex === optIdx;
                  const isCorrectOpt = showResults && q.correctIndex === optIdx;
                  const isWrongSelected = showResults && isSelected && !isCorrectOpt;

                  let style = 'border-border bg-card text-foreground hover:bg-surface-table';
                  if (isInProgress && isSelected) {
                    style = 'border-brand-500 bg-surface-subtle text-brand-900 ring-1 ring-brand-500';
                  } else if (isCorrectOpt) {
                    style = 'border-emerald-400 dark:border-emerald-600/80 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300';
                  } else if (isWrongSelected) {
                    style = 'border-red-300 dark:border-red-700/70 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300';
                  }

                  return (
                    <label
                      key={optIdx}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm transition ${style} ${
                        !isInProgress ? 'cursor-default' : ''
                      }`}
                    >
                      <input
                        type="radio"
                        name={`q-${q.id}`}
                        disabled={!isInProgress}
                        checked={isSelected}
                        onChange={() => handleSelectOption(q.id, optIdx)}
                        className="h-4 w-4 text-primary focus:ring-brand-500"
                      />
                      <span className="font-semibold">{String.fromCharCode(65 + optIdx)}.</span>
                      <span className="flex-1">{opt}</span>
                    </label>
                  );
                })}
              </div>

              {showResults && q.explanation && (
                <p className="mt-3 rounded-lg bg-surface-table p-3 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Explanation:</span> {q.explanation}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {isInProgress && (
        <div className="flex justify-end">
          <button
            onClick={() => submitAttempt(false)}
            disabled={submitting}
            className="btn-primary px-6 py-2.5"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {submitting ? 'Submitting...' : 'Submit Assessment'}
          </button>
        </div>
      )}
    </div>
  );
}
