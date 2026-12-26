'use client';

import { CheckCircle2, Clock, Lock, Plus, Send, Trash2 } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { Difficulty } from '@/lib/types';

interface AssessmentSummary {
  id: string;
  title: string;
  durationMinutes: number;
  passingMarks: number;
  isPublished: boolean;
  resultsReleased: boolean;
  _count: { questions: number; attempts: number };
}

interface ApprovedQuestion {
  id: string;
  prompt: string;
  difficulty: Difficulty;
  topic: { id: string; title: string };
}

interface AssessmentDetail extends AssessmentSummary {
  description: string;
  totalMarks: number;
  questions: Array<{
    id: string;
    questionId: string;
    marks: number;
    question: {
      id: string;
      prompt: string;
      options: string[];
      correctIndex: number;
      difficulty: Difficulty;
      topic: { id: string; title: string };
    };
  }>;
}

export function AssessmentsTab({
  courseId,
  assessments,
  onChanged,
}: {
  courseId: string;
  assessments: AssessmentSummary[];
  onChanged: () => Promise<void>;
}) {
  const [form, setForm] = useState({
    title: '',
    description: '',
    durationMinutes: 30,
    passingMarks: 1,
  });
  const [creating, setCreating] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AssessmentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [approvedQuestions, setApprovedQuestions] = useState<ApprovedQuestion[]>([]);
  const [pickQuestionId, setPickQuestionId] = useState('');
  const [pickMarks, setPickMarks] = useState(1);
  const [busy, setBusy] = useState(false);

  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const loadApproved = useCallback(async () => {
    try {
      const data = await apiFetch<{ questions: ApprovedQuestion[] }>(
        `/api/instructor/courses/${courseId}/questions?status=APPROVED`
      );
      setApprovedQuestions(data.questions);
    } catch {
      // surfaced on action
    }
  }, [courseId]);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const data = await apiFetch<{ assessment: AssessmentDetail }>(`/api/instructor/assessments/${id}`);
      setDetail(data.assessment);
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to load assessment' });
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApproved();
  }, [loadApproved]);

  useEffect(() => {
    if (!selectedId && assessments.length > 0) {
      setSelectedId(assessments[0].id);
    }
  }, [assessments, selectedId]);

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ assessment: AssessmentDetail }>(
        `/api/instructor/courses/${courseId}/assessments`,
        {
          method: 'POST',
          body: {
            title: form.title.trim(),
            description: form.description.trim(),
            durationMinutes: Number(form.durationMinutes),
            passingMarks: Number(form.passingMarks),
          },
        }
      );
      setForm({ title: '', description: '', durationMinutes: 30, passingMarks: 1 });
      setNotice({ tone: 'success', text: `Created assessment "${res.assessment.title}".` });
      await onChanged();
      setSelectedId(res.assessment.id);
      setDetail(res.assessment);
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not create assessment' });
    } finally {
      setCreating(false);
    }
  };

  const handleAddQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !pickQuestionId || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ assessment: AssessmentDetail }>(
        `/api/instructor/assessments/${detail.id}/questions`,
        {
          method: 'POST',
          body: { questionId: pickQuestionId, marks: Number(pickMarks) },
        }
      );
      setDetail(res.assessment);
      setPickQuestionId('');
      setPickMarks(1);
      setNotice({ tone: 'success', text: 'Question added to assessment.' });
      await onChanged();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not add question' });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveQuestion = async (questionId: string) => {
    if (!detail || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ assessment: AssessmentDetail }>(
        `/api/instructor/assessments/${detail.id}/questions/${questionId}`,
        { method: 'DELETE' }
      );
      setDetail(res.assessment);
      setNotice({ tone: 'success', text: 'Question removed.' });
      await onChanged();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not remove question' });
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (!detail || busy) return;
    if (!confirm('Publish this assessment? Its questions and settings will be locked.')) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ assessment: AssessmentDetail }>(
        `/api/instructor/assessments/${detail.id}/publish`,
        { method: 'POST' }
      );
      setDetail(res.assessment);
      setNotice({ tone: 'success', text: 'Assessment published. Questions are now locked.' });
      await onChanged();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not publish assessment' });
    } finally {
      setBusy(false);
    }
  };

  const handleReleaseResults = async () => {
    if (!detail || busy) return;
    if (!confirm('Release scores and correct answers to students?')) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ assessment: AssessmentDetail }>(
        `/api/instructor/assessments/${detail.id}/release-results`,
        { method: 'POST' }
      );
      setDetail(res.assessment);
      setNotice({ tone: 'success', text: 'Results released to students.' });
      await onChanged();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not release results' });
    } finally {
      setBusy(false);
    }
  };

  const attachedIds = new Set(detail?.questions.map((q) => q.questionId) || []);
  const availableQuestions = approvedQuestions.filter((q) => !attachedIds.has(q.id));

  return (
    <div className="space-y-6">
      {notice && (
        <NoticeBanner tone={notice.tone} message={notice.text} onClose={() => setNotice(null)} />
      )}

      {/* Create Assessment */}
      <form onSubmit={handleCreate} className="card space-y-3 p-5">
        <h3 className="text-sm font-semibold text-foreground">Create Assessment</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            required
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Assessment title (e.g. Midterm Quiz)"
            className="input sm:col-span-2"
          />
          <div>
            <input
              type="number"
              required
              min={1}
              max={300}
              value={form.durationMinutes}
              onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })}
              placeholder="Duration (min)"
              className="input"
              aria-label="Duration in minutes"
            />
            <span className="mt-0.5 block text-[11px] text-muted-foreground">Duration (minutes)</span>
          </div>
          <div>
            <input
              type="number"
              required
              min={0}
              step="0.5"
              value={form.passingMarks}
              onChange={(e) => setForm({ ...form, passingMarks: Number(e.target.value) })}
              placeholder="Passing marks"
              className="input"
              aria-label="Passing marks"
            />
            <span className="mt-0.5 block text-[11px] text-muted-foreground">Passing marks</span>
          </div>
        </div>
        <input
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          placeholder="Instructions or description (optional)"
          className="input"
        />
        <button type="submit" disabled={creating} className="btn-primary">
          <Plus className="h-4 w-4" />
          {creating ? 'Creating...' : 'Create Draft Assessment'}
        </button>
      </form>

      {assessments.length === 0 ? (
        <EmptyState
          title="No assessments yet"
          description="Create an assessment, attach APPROVED questions, and publish it for enrolled students."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Assessment list */}
          <div className="space-y-2.5 lg:col-span-1">
            {assessments.map((a) => (
              <button
                key={a.id}
                onClick={() => setSelectedId(a.id)}
                className={`card w-full p-4 text-left transition ${
                  selectedId === a.id
                    ? 'border-brand-500 ring-2 ring-brand-500/20'
                    : 'hover:border-border'
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={a.isPublished ? 'green' : 'amber'}>
                    {a.isPublished ? 'Published' : 'Draft'}
                  </Badge>
                  {a.resultsReleased && <Badge tone="purple">Results Released</Badge>}
                </div>
                <p className="mt-2 font-semibold text-foreground">{a.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {a.durationMinutes} min · Pass: {a.passingMarks} · {a._count.questions} Q · {a._count.attempts} attempts
                </p>
              </button>
            ))}
          </div>

          {/* Detail panel */}
          <div className="lg:col-span-2">
            {detailLoading ? (
              <LoadingState label="Loading assessment details..." />
            ) : !detail ? (
              <EmptyState title="Select an assessment" description="Choose an assessment to manage its questions." />
            ) : (
              <div className="card space-y-5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={detail.isPublished ? 'green' : 'amber'}>
                        {detail.isPublished ? 'Published & Locked' : 'Draft'}
                      </Badge>
                      {detail.resultsReleased && <Badge tone="purple">Results Released</Badge>}
                    </div>
                    <h3 className="mt-2 text-xl font-bold text-foreground">{detail.title}</h3>
                    {detail.description && <p className="mt-1 text-sm text-muted-foreground">{detail.description}</p>}
                    <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {detail.durationMinutes} min
                      </span>
                      <span>Total Marks: {detail.totalMarks}</span>
                      <span>Passing Marks: {detail.passingMarks}</span>
                      <span>Attempts: {detail._count.attempts}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!detail.isPublished && (
                      <button
                        onClick={handlePublish}
                        disabled={busy || detail.questions.length === 0}
                        className="btn-primary text-xs"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Publish & Lock
                      </button>
                    )}
                    {detail.isPublished && !detail.resultsReleased && (
                      <button onClick={handleReleaseResults} disabled={busy} className="btn-primary text-xs">
                        <Send className="h-3.5 w-3.5" />
                        Release Results
                      </button>
                    )}
                  </div>
                </div>

                {/* Add approved question */}
                {!detail.isPublished && (
                  <form
                    onSubmit={handleAddQuestion}
                    className="rounded-lg border border-border bg-surface-table p-4"
                  >
                    <p className="mb-2 text-xs font-semibold text-muted-foreground">
                      Add APPROVED Question to Assessment
                    </p>
                    {availableQuestions.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No remaining approved questions in this course. Approve more in the Question Bank & AI tab.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <select
                          value={pickQuestionId}
                          onChange={(e) => setPickQuestionId(e.target.value)}
                          className="input flex-1"
                        >
                          <option value="">Select an approved question...</option>
                          {availableQuestions.map((q) => (
                            <option key={q.id} value={q.id}>
                              [{q.topic.title} · {q.difficulty}] {q.prompt}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0.5}
                          step="0.5"
                          value={pickMarks}
                          onChange={(e) => setPickMarks(Number(e.target.value))}
                          className="input w-full sm:w-24"
                          aria-label="Question marks"
                        />
                        <button
                          type="submit"
                          disabled={!pickQuestionId || busy}
                          className="btn-primary shrink-0 text-xs"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add
                        </button>
                      </div>
                    )}
                  </form>
                )}

                {/* Attached questions */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Questions ({detail.questions.length})
                  </h4>
                  {detail.questions.length === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">No questions added yet.</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {detail.questions.map((aq, idx) => (
                        <li
                          key={aq.id}
                          className="flex items-start justify-between gap-3 rounded-lg border border-border p-3.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="font-semibold text-muted-foreground">Q{idx + 1}.</span>
                              <Badge tone="slate">{aq.question.topic.title}</Badge>
                              <Badge tone="blue">{aq.question.difficulty}</Badge>
                              <Badge tone="green">{aq.marks} mark(s)</Badge>
                            </div>
                            <p className="mt-1.5 text-sm font-medium text-foreground">{aq.question.prompt}</p>
                            <p className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-800 dark:text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              Correct: {String.fromCharCode(65 + aq.question.correctIndex)}.{' '}
                              {aq.question.options[aq.question.correctIndex]}
                            </p>
                          </div>
                          {!detail.isPublished && (
                            <button
                              onClick={() => handleRemoveQuestion(aq.questionId)}
                              disabled={busy}
                              className="rounded p-1.5 text-muted-foreground hover:bg-red-50 dark:bg-red-950/40 hover:text-red-700 dark:text-red-300"
                              aria-label="Remove question"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
