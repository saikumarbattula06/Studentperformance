'use client';

import { CheckCircle2, Sparkles, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface ExplanationItem {
  id: string;
  questionId: string;
  correctExplanation: string;
  incorrectExplanation: string;
  stepByStep: string | null;
  status: 'DRAFT' | 'APPROVED' | 'REJECTED';
  question: {
    id: string;
    prompt: string;
    difficulty: string;
    topic: { title: string; course: { code: string } };
  };
}

interface QuestionOpt {
  id: string;
  prompt: string;
  course: { code: string };
}

export default function InstructorExplanationsPage() {
  const [items, setItems] = useState<ExplanationItem[]>([]);
  const [questions, setQuestions] = useState<QuestionOpt[]>([]);
  const [pickQId, setPickQId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [expRes, qRes] = await Promise.all([
        apiFetch<{ explanations: ExplanationItem[] }>('/api/questions/explanations/list'),
        apiFetch<{ questions: QuestionOpt[] }>('/api/question-bank/questions?limit=50'),
      ]);
      setItems(expRes.explanations);
      setQuestions(qRes.questions);
      if (qRes.questions.length > 0 && !pickQId) setPickQId(qRes.questions[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load AI explanations');
    } finally {
      setLoading(false);
    }
  }, [pickQId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleGenerate = async () => {
    if (!pickQId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/questions/${pickQId}/explanation/generate`, {
        method: 'POST',
      });
      setNotice(res.message);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Generation failed');
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (qId: string, status: 'APPROVED' | 'REJECTED') => {
    await apiFetch(`/api/questions/${qId}/explanation/status`, {
      method: 'PATCH',
      body: { status },
    });
    setNotice(`Explanation marked as ${status}.`);
    await load();
  };

  if (loading) return <LoadingState label="Loading AI explanations..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <Sparkles className="h-6 w-6 text-primary" />
          AI Answer Explanations
        </h1>
        <p className="text-sm text-muted-foreground">
          Draft, review, and approve AI answer explanations. Students only see APPROVED explanations after assessment results are released.
        </p>
      </div>

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={load} />}

      <div className="card flex flex-col gap-3 p-5 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="label">Generate Explanation for Question</label>
          <select value={pickQId} onChange={(e) => setPickQId(e.target.value)} className="input">
            {questions.map((q) => (
              <option key={q.id} value={q.id}>
                [{q.course.code}] {q.prompt}
              </option>
            ))}
          </select>
        </div>
        <button onClick={handleGenerate} disabled={busy || !pickQId} className="btn-primary">
          <Sparkles className="h-4 w-4" />
          {busy ? 'Generating...' : 'Generate Draft'}
        </button>
      </div>

      {items.length === 0 ? (
        <EmptyState title="No explanations drafted yet" />
      ) : (
        <div className="space-y-3">
          {items.map((ex) => (
            <div key={ex.id} className="card space-y-2.5 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="blue">{ex.question.topic.course.code}</Badge>
                  <Badge tone={ex.status === 'APPROVED' ? 'green' : ex.status === 'REJECTED' ? 'red' : 'amber'}>
                    {ex.status}
                  </Badge>
                </div>
                <div className="flex gap-1.5">
                  {ex.status !== 'APPROVED' && (
                    <button onClick={() => setStatus(ex.questionId, 'APPROVED')} className="btn-secondary px-2.5 py-1 text-xs text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                  )}
                  {ex.status !== 'REJECTED' && (
                    <button onClick={() => setStatus(ex.questionId, 'REJECTED')} className="btn-danger px-2.5 py-1 text-xs">
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  )}
                </div>
              </div>
              <p className="text-sm font-semibold text-foreground">{ex.question.prompt}</p>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 rounded p-2.5">
                <span className="font-semibold">Why correct:</span> {ex.correctExplanation}
              </p>
              {ex.incorrectExplanation && (
                <p className="text-xs text-muted-foreground bg-surface-table rounded p-2.5">
                  <span className="font-semibold">Why others are wrong:</span> {ex.incorrectExplanation}
                </p>
              )}
              {ex.stepByStep && (
                <p className="whitespace-pre-wrap text-xs text-muted-foreground">{ex.stepByStep}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
