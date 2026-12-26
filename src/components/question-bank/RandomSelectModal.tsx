'use client';

import { CheckCircle2, Loader2, Shuffle, X } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { Badge } from '@/components/Badge';
import { NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import { TagBadge } from './TagBadge';
import type { QbCourseContext, QbQuestion } from './types';

export function RandomSelectModal({
  courses,
  defaultCourseId,
  onClose,
  onCommitted,
}: {
  courses: QbCourseContext[];
  defaultCourseId?: string;
  onClose: () => void;
  onCommitted: () => Promise<void>;
}) {
  const [courseId, setCourseId] = useState(defaultCourseId || courses[0]?.id || '');
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [mode, setMode] = useState<'total' | 'distribution'>('distribution');
  const [totalCount, setTotalCount] = useState(3);
  const [easy, setEasy] = useState(1);
  const [medium, setMedium] = useState(1);
  const [hard, setHard] = useState(1);
  const [questionType, setQuestionType] = useState('MCQ');
  const [assessmentId, setAssessmentId] = useState('');
  const [marks, setMarks] = useState(1);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [preview, setPreview] = useState<QbQuestion[] | null>(null);

  const course = courses.find((c) => c.id === courseId);

  const toggleItem = (list: string[], id: string, setter: (v: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const runSelection = async (commit: boolean) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const payload: Record<string, unknown> = {
        courseId,
        topicIds,
        tagIds,
        questionType,
        marks: Number(marks),
        commitToAssessment: commit,
      };
      if (assessmentId) payload.assessmentId = assessmentId;
      if (mode === 'distribution') {
        payload.difficultyDistribution = {
          EASY: Number(easy),
          MEDIUM: Number(medium),
          HARD: Number(hard),
        };
      } else {
        payload.count = Number(totalCount);
      }

      const res = await apiFetch<{
        count: number;
        committedToAssessment: boolean;
        questions: QbQuestion[];
      }>('/api/question-bank/random-select', { method: 'POST', body: payload });

      setPreview(res.questions);
      if (res.committedToAssessment) {
        setSuccess(`Added ${res.count} randomly selected approved question(s) to the draft assessment.`);
        await onCommitted();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Selection failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async (e: FormEvent) => {
    e.preventDefault();
    await runSelection(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="card flex max-h-[90vh] w-full max-w-2xl flex-col p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shuffle className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold text-foreground">Random Question Selection</h2>
          </div>
          <button onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-surface-subtle" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          {error && <NoticeBanner tone="error" message={error} onClose={() => setError(null)} />}
          {success && <NoticeBanner tone="success" message={success} onClose={() => setSuccess(null)} />}

          <form onSubmit={handlePreview} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Course</label>
                <select
                  value={courseId}
                  onChange={(e) => {
                    setCourseId(e.target.value);
                    setTopicIds([]);
                    setTagIds([]);
                    setAssessmentId('');
                    setPreview(null);
                  }}
                  className="input"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Question Type</label>
                <select value={questionType} onChange={(e) => setQuestionType(e.target.value)} className="input">
                  <option value="MCQ">MCQ</option>
                </select>
              </div>
            </div>

            {course && course.topics.length > 0 && (
              <div>
                <label className="label">Topics (leave empty for all)</label>
                <div className="flex flex-wrap gap-1.5">
                  {course.topics.map((t) => {
                    const active = topicIds.includes(t.id);
                    return (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => toggleItem(topicIds, t.id, setTopicIds)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                          active
                            ? 'border-brand-500 bg-brand-600 text-white'
                            : 'border-border bg-card text-muted-foreground hover:bg-surface-table'
                        }`}
                      >
                        {t.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {course && course.questionTags.length > 0 && (
              <div>
                <label className="label">Tags (must match all selected)</label>
                <div className="flex flex-wrap gap-1.5">
                  {course.questionTags.map((t) => {
                    const active = tagIds.includes(t.id);
                    return (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => toggleItem(tagIds, t.id, setTagIds)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                          active
                            ? 'border-brand-500 bg-surface-subtle text-primary ring-1 ring-brand-500'
                            : 'border-border bg-card text-muted-foreground hover:bg-surface-table'
                        }`}
                      >
                        #{t.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-lg border border-border bg-surface-table p-4 space-y-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMode('distribution')}
                  className={`rounded-md px-3 py-1 text-xs font-semibold ${
                    mode === 'distribution' ? 'bg-brand-600 text-white' : 'bg-card text-muted-foreground border border-border'
                  }`}
                >
                  By Difficulty Distribution
                </button>
                <button
                  type="button"
                  onClick={() => setMode('total')}
                  className={`rounded-md px-3 py-1 text-xs font-semibold ${
                    mode === 'total' ? 'bg-brand-600 text-white' : 'bg-card text-muted-foreground border border-border'
                  }`}
                >
                  By Total Count
                </button>
              </div>

              {mode === 'distribution' ? (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="label">Easy</label>
                    <input type="number" min={0} max={50} value={easy} onChange={(e) => setEasy(Number(e.target.value))} className="input" />
                  </div>
                  <div>
                    <label className="label">Medium</label>
                    <input type="number" min={0} max={50} value={medium} onChange={(e) => setMedium(Number(e.target.value))} className="input" />
                  </div>
                  <div>
                    <label className="label">Hard</label>
                    <input type="number" min={0} max={50} value={hard} onChange={(e) => setHard(Number(e.target.value))} className="input" />
                  </div>
                </div>
              ) : (
                <div className="max-w-[160px]">
                  <label className="label">Number of Questions</label>
                  <input type="number" min={1} max={100} value={totalCount} onChange={(e) => setTotalCount(Number(e.target.value))} className="input" />
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="label">Optional: Add to Draft Assessment</label>
                <select value={assessmentId} onChange={(e) => setAssessmentId(e.target.value)} className="input">
                  <option value="">Preview only (do not attach)</option>
                  {(course?.assessments ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({a._count.questions} Q)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Marks / Q</label>
                <input type="number" min={0.5} step="0.5" value={marks} onChange={(e) => setMarks(Number(e.target.value))} className="input" />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button type="submit" disabled={busy || !courseId} className="btn-secondary">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />}
                Roll Random Preview
              </button>
              {assessmentId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runSelection(true)}
                  className="btn-primary"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Select & Add to Assessment
                </button>
              )}
            </div>
          </form>

          {preview && (
            <div className="space-y-2 border-t border-border pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Selected Approved Questions ({preview.length})
              </p>
              <ul className="space-y-2">
                {preview.map((q, idx) => (
                  <li key={q.id} className="rounded-lg border border-border bg-surface-table/70 p-3">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-semibold text-muted-foreground">#{idx + 1}</span>
                      <Badge tone="blue">{q.difficulty}</Badge>
                      <Badge tone="slate">{q.topic.title}</Badge>
                      {q.tags.map((t) => (
                        <TagBadge key={t.id} name={t.name} color={t.color} />
                      ))}
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-foreground">{q.prompt}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
