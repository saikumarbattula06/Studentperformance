'use client';

import { CheckCircle2, Play, TrendingDown, TrendingUp, XCircle, Zap } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { Difficulty } from '@/lib/types';

interface CourseOpt {
  id: string;
  code: string;
  title: string;
}

interface PracticeQ {
  id: string;
  prompt: string;
  options: string[];
  difficulty: Difficulty;
  topic: { id: string; title: string };
}

interface PracticeSession {
  id: string;
  mode: 'ADAPTIVE' | 'TOPIC' | 'WEAK_TOPIC';
  currentDifficulty: Difficulty;
  targetQuestions: number;
  answeredCount: number;
  correctCount: number;
  status: 'IN_PROGRESS' | 'COMPLETED';
  startedAt: string;
  course: { id: string; code: string; title: string };
}

interface Feedback {
  isCorrect: boolean;
  correctIndex: number;
  explanation: string;
  previousDifficulty: Difficulty;
  nextDifficulty: Difficulty;
}

export default function AdaptivePracticePage() {
  const [courses, setCourses] = useState<CourseOpt[]>([]);
  const [courseId, setCourseId] = useState('');
  const [mode, setMode] = useState<'ADAPTIVE' | 'WEAK_TOPIC'>('ADAPTIVE');
  const [targetQuestions, setTargetQuestions] = useState(5);

  const [history, setHistory] = useState<PracticeSession[]>([]);
  const [summary, setSummary] = useState({ totalSessions: 0, completedSessions: 0, totalAnswered: 0, totalCorrect: 0, accuracy: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeSession, setActiveSession] = useState<PracticeSession | null>(null);
  const [question, setQuestion] = useState<PracticeQ | null>(null);
  const [pickedOpt, setPickedOpt] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pendingNext, setPendingNext] = useState<PracticeQ | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, hRes] = await Promise.all([
        apiFetch<{ courses: CourseOpt[] }>('/api/student/courses'),
        apiFetch<{ summary: typeof summary; sessions: PracticeSession[] }>('/api/practice/history'),
      ]);
      setCourses(cRes.courses);
      if (cRes.courses.length > 0 && !courseId) setCourseId(cRes.courses[0].id);
      setSummary(hRes.summary);
      setHistory(hRes.sessions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load practice hub');
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    load();
  }, [load]);

  const startSession = async () => {
    if (!courseId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    setFeedback(null);
    setPickedOpt(null);
    try {
      const res = await apiFetch<{ session: PracticeSession; nextQuestion: PracticeQ }>('/api/practice/sessions', {
        method: 'POST',
        body: { courseId, mode, targetQuestions },
      });
      setActiveSession(res.session);
      setQuestion(res.nextQuestion);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start practice session');
    } finally {
      setBusy(false);
    }
  };

  const submitAnswer = async () => {
    if (!activeSession || !question || pickedOpt === null) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        feedback: Feedback;
        session: PracticeSession;
        nextQuestion: PracticeQ | null;
        pointsAwarded: number;
      }>(`/api/practice/sessions/${activeSession.id}/answer`, {
        method: 'POST',
        body: { questionId: question.id, selectedIndex: pickedOpt },
      });
      setFeedback(res.feedback);
      setActiveSession((prev) =>
        prev
          ? {
              ...prev,
              ...res.session,
              course: res.session.course ?? prev.course,
            }
          : res.session
      );
      setPendingNext(res.nextQuestion);
      if (res.pointsAwarded > 0) {
        setNotice(`Practice complete! Earned +${res.pointsAwarded} learning points.`);
      }
      if (res.session.status === 'COMPLETED') {
        load();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to submit answer');
    } finally {
      setBusy(false);
    }
  };

  const goNext = () => {
    setQuestion(pendingNext);
    setPendingNext(null);
    setFeedback(null);
    setPickedOpt(null);
  };

  if (loading && !activeSession) return <LoadingState label="Loading adaptive practice..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <Zap className="h-6 w-6 text-primary" />
          Adaptive Learning & Practice
        </h1>
        <p className="text-sm text-muted-foreground">
          Practice dynamically adjusts difficulty based on your answers. Completely separate from official graded exams.
        </p>
      </div>

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={load} />}

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Sessions</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{summary.totalSessions}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Completed</p>
          <p className="mt-1 text-2xl font-bold text-primary">{summary.completedSessions}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Questions Practiced</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{summary.totalAnswered}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium text-muted-foreground">Practice Accuracy</p>
          <p className="mt-1 text-2xl font-bold text-emerald-800 dark:text-emerald-300">{summary.accuracy}%</p>
        </div>
      </div>

      {/* Active Session */}
      {activeSession && question ? (
        <div className="card space-y-5 border-brand-200 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="blue">{activeSession.course?.code ?? 'Course'}</Badge>
              <Badge tone="purple">{question.difficulty}</Badge>
              <Badge tone="slate">{question.topic.title}</Badge>
            </div>
            <span className="text-xs font-semibold text-muted-foreground">
              Question {Math.min(activeSession.answeredCount + (feedback ? 0 : 1), activeSession.targetQuestions)} of{' '}
              {activeSession.targetQuestions} · Score: {activeSession.correctCount}/{activeSession.answeredCount}
            </span>
          </div>

          <p className="text-base font-semibold text-foreground">{question.prompt}</p>

          <div className="space-y-2">
            {question.options.map((opt, idx) => {
              const selected = pickedOpt === idx;
              const isCorrectOpt = feedback && feedback.correctIndex === idx;
              const isWrongPicked = feedback && selected && !feedback.isCorrect;
              let cls = 'border-border bg-card hover:bg-surface-table';
              if (!feedback && selected) cls = 'border-brand-500 bg-surface-subtle ring-1 ring-brand-500';
              else if (isCorrectOpt) cls = 'border-emerald-400 dark:border-emerald-600/80 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300';
              else if (isWrongPicked) cls = 'border-red-300 dark:border-red-700/70 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300';

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={Boolean(feedback)}
                  onClick={() => setPickedOpt(idx)}
                  className={`flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm transition ${cls}`}
                >
                  <span className="font-bold">{String.fromCharCode(65 + idx)}.</span>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>

          {feedback && (
            <div className={`rounded-lg border p-4 text-sm ${feedback.isCorrect ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40'}`}>
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                {feedback.isCorrect ? (
                  <span className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" /> Correct!
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-300">
                    <XCircle className="h-4 w-4" /> Not quite right
                  </span>
                )}
                {feedback.nextDifficulty !== feedback.previousDifficulty && (
                  <Badge tone="purple">
                    {feedback.isCorrect ? <TrendingUp className="mr-1 inline h-3 w-3" /> : <TrendingDown className="mr-1 inline h-3 w-3" />}
                    Difficulty adjusted: {feedback.previousDifficulty} → {feedback.nextDifficulty}
                  </Badge>
                )}
              </div>
              {feedback.explanation && <p className="mt-2 text-xs text-muted-foreground">{feedback.explanation}</p>}
            </div>
          )}

          <div className="flex justify-end gap-2">
            {!feedback ? (
              <button onClick={submitAnswer} disabled={pickedOpt === null || busy} className="btn-primary">
                Submit Answer
              </button>
            ) : pendingNext ? (
              <button onClick={goNext} className="btn-primary">
                Next Question
              </button>
            ) : (
              <button
                onClick={() => {
                  setActiveSession(null);
                  setQuestion(null);
                  setFeedback(null);
                }}
                className="btn-primary"
              >
                Finish Session
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="card space-y-4 p-5">
          <h2 className="text-sm font-semibold text-foreground">Start New Adaptive Practice Session</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label">Course</label>
              <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="input">
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Mode</label>
              <select value={mode} onChange={(e) => setMode(e.target.value as 'ADAPTIVE' | 'WEAK_TOPIC')} className="input">
                <option value="ADAPTIVE">Adaptive (All Topics)</option>
                <option value="WEAK_TOPIC">Weak Topic Focus (&lt;50%)</option>
              </select>
            </div>
            <div>
              <label className="label">Questions</label>
              <input
                type="number"
                min={1}
                max={20}
                value={targetQuestions}
                onChange={(e) => setTargetQuestions(Number(e.target.value))}
                className="input"
              />
            </div>
          </div>
          <button onClick={startSession} disabled={busy || !courseId} className="btn-primary">
            <Play className="h-4 w-4" />
            {busy ? 'Starting...' : 'Start Practice'}
          </button>
        </div>
      )}

      {/* History */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Practice History</h2>
        {history.length === 0 ? (
          <EmptyState title="No practice sessions yet" description="Start an adaptive session above to build mastery." />
        ) : (
          <div className="card overflow-x-auto">
            <table className="min-w-full divide-y divide-border text-sm">
              <thead className="bg-surface-table text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Level</th>
                  <th className="px-4 py-3">Started</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3"><Badge tone="blue">{s.course.code}</Badge></td>
                    <td className="px-4 py-3 text-muted-foreground">{s.mode}</td>
                    <td className="px-4 py-3">
                      <Badge tone={s.status === 'COMPLETED' ? 'green' : 'amber'}>{s.status}</Badge>
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {s.correctCount}/{s.answeredCount}
                    </td>
                    <td className="px-4 py-3"><Badge tone="purple">{s.currentDifficulty}</Badge></td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{new Date(s.startedAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
