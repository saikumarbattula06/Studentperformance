'use client';

import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  History,
  Lock,
  RotateCcw,
  Save,
  Tag,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { TagBadge } from '@/components/question-bank/TagBadge';
import type { QbCourseContext, QbQuestionDetail, QbVersion } from '@/components/question-bank/types';
import { ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { Difficulty, QuestionStatus } from '@/lib/types';

export default function QuestionDetailPage() {
  const params = useParams<{ questionId: string }>();
  const router = useRouter();
  const questionId = params?.questionId ?? '';

  const [detail, setDetail] = useState<QbQuestionDetail | null>(null);
  const [courseCtx, setCourseCtx] = useState<QbCourseContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Edit state
  const [prompt, setPrompt] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [explanation, setExplanation] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('MEDIUM');
  const [status, setStatus] = useState<QuestionStatus>('DRAFT');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [changeNote, setChangeNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Version compare state
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [qRes, cRes] = await Promise.all([
        apiFetch<{ question: QbQuestionDetail }>(`/api/question-bank/questions/${questionId}`),
        apiFetch<{ courses: QbCourseContext[] }>('/api/question-bank/courses'),
      ]);
      const q = qRes.question;
      setDetail(q);
      setCourseCtx(cRes.courses.find((c) => c.id === q.course.id) ?? null);
      setPrompt(q.prompt);
      setOptions([...q.options]);
      setCorrectIndex(q.correctIndex);
      setExplanation(q.explanation || '');
      setDifficulty(q.difficulty);
      setStatus(q.status);
      setTagIds(q.tags.map((t) => t.id));
      if (q.versions.length >= 2) {
        setCompareA(q.versions[1].id);
        setCompareB(q.versions[0].id);
      } else if (q.versions.length === 1) {
        setCompareA(q.versions[0].id);
        setCompareB(q.versions[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load question');
    } finally {
      setLoading(false);
    }
  }, [questionId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || detail.isLocked) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch(`/api/question-bank/questions/${detail.id}`, {
        method: 'PATCH',
        body: {
          prompt: prompt.trim(),
          options: options.map((o) => o.trim()),
          correctIndex,
          explanation: explanation.trim(),
          difficulty,
          status,
          tagIds,
          changeNote: changeNote.trim() || undefined,
        },
      });
      setChangeNote('');
      setNotice({ tone: 'success', text: 'Saved new version of this question.' });
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Update failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTagsOnly = async () => {
    if (!detail) return;
    try {
      await apiFetch(`/api/question-bank/questions/${detail.id}/tags`, {
        method: 'POST',
        body: { tagIds },
      });
      setNotice({ tone: 'success', text: 'Tags updated.' });
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update tags' });
    }
  };

  const handleClone = async () => {
    if (!detail) return;
    try {
      const res = await apiFetch<{ question: { id: string } }>(`/api/question-bank/questions/${detail.id}/clone`, {
        method: 'POST',
      });
      router.push(`/instructor/question-bank/${res.question.id}`);
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Clone failed' });
    }
  };

  const handleRestore = async (v: QbVersion) => {
    if (!detail || detail.isLocked) return;
    if (!confirm(`Restore version v${v.versionNumber} as a new version?`)) return;
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/question-bank/questions/${detail.id}/versions/${v.id}/restore`,
        { method: 'POST' }
      );
      setNotice({ tone: 'success', text: res.message });
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Restore failed' });
    }
  };

  if (loading) return <LoadingState label="Loading question details..." />;
  if (error || !detail) return <ErrorState message={error || 'Question not found'} onRetry={load} />;

  const vA = detail.versions.find((v) => v.id === compareA) ?? null;
  const vB = detail.versions.find((v) => v.id === compareB) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            href="/instructor/question-bank"
            className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Question Bank
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="blue">{detail.course.code}</Badge>
            <Badge tone="slate">{detail.topic.title}</Badge>
            <Badge tone={detail.status === 'APPROVED' ? 'green' : detail.status === 'REJECTED' ? 'red' : 'amber'}>
              {detail.status}
            </Badge>
            <Badge tone="purple">v{detail.currentVersion}</Badge>
            {detail.isLocked && (
              <Badge tone="slate">
                <Lock className="mr-1 h-3 w-3" /> Locked by Published Assessment
              </Badge>
            )}
          </div>
          <h1 className="mt-2 text-xl font-bold text-foreground">{detail.prompt}</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Created by {detail.createdBy.name} · Used in {detail.usageCount} assessment(s)
          </p>
        </div>
        <button onClick={handleClone} className="btn-secondary shrink-0">
          <Copy className="h-4 w-4" /> Clone as Editable Draft
        </button>
      </div>

      {notice && <NoticeBanner tone={notice.tone} message={notice.text} onClose={() => setNotice(null)} />}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Editor */}
        <form onSubmit={handleSave} className="card space-y-4 p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">
              {detail.isLocked ? 'Question Snapshot (Read-Only)' : 'Edit Question (Creates New Version)'}
            </h2>
            {!detail.isLocked && (
              <button type="submit" disabled={saving} className="btn-primary px-3 py-1.5 text-xs">
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save New Version'}
              </button>
            )}
          </div>

          <div>
            <label className="label">Prompt</label>
            <textarea
              disabled={detail.isLocked}
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="input"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {options.map((opt, idx) => (
              <div key={idx}>
                <label className="label">Option {String.fromCharCode(65 + idx)}</label>
                <input
                  disabled={detail.isLocked}
                  value={opt}
                  onChange={(e) => {
                    const next = [...options];
                    next[idx] = e.target.value;
                    setOptions(next);
                  }}
                  className="input"
                />
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label">Correct Answer</label>
              <select
                disabled={detail.isLocked}
                value={correctIndex}
                onChange={(e) => setCorrectIndex(Number(e.target.value))}
                className="input"
              >
                {[0, 1, 2, 3].map((i) => (
                  <option key={i} value={i}>
                    Option {String.fromCharCode(65 + i)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Difficulty</label>
              <select
                disabled={detail.isLocked}
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                className="input"
              >
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
            </div>
            <div>
              <label className="label">Status</label>
              <select
                disabled={detail.isLocked}
                value={status}
                onChange={(e) => setStatus(e.target.value as QuestionStatus)}
                className="input"
              >
                <option value="DRAFT">Draft</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
          </div>

          <div>
            <label className="label">Explanation</label>
            <textarea
              disabled={detail.isLocked}
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              className="input"
            />
          </div>

          {!detail.isLocked && (
            <div>
              <label className="label">Change Note</label>
              <input
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                placeholder="Describe what changed in this version"
                className="input"
              />
            </div>
          )}
        </form>

        {/* Sidebar: Tags, Usage, Similar */}
        <div className="space-y-4">
          <div className="card space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Tag className="h-4 w-4 text-primary" /> Tags
              </h3>
              <button onClick={handleSaveTagsOnly} className="text-xs font-medium text-primary hover:underline">
                Save Tags
              </button>
            </div>
            {courseCtx && courseCtx.questionTags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {courseCtx.questionTags.map((t) => {
                  const active = tagIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setTagIds((prev) =>
                          prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                        )
                      }
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                        active
                          ? 'border-brand-600 bg-brand-600 text-white'
                          : 'border-border bg-surface-table text-muted-foreground hover:bg-surface-subtle'
                      }`}
                    >
                      #{t.name}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No course tags defined yet.</p>
            )}
            <div className="flex flex-wrap gap-1 pt-1">
              {detail.tags.map((t) => (
                <TagBadge key={t.id} name={t.name} color={t.color} />
              ))}
            </div>
          </div>

          <div className="card space-y-2 p-5">
            <h3 className="text-sm font-semibold text-foreground">Assessment Usage ({detail.usages.length})</h3>
            {detail.usages.length === 0 ? (
              <p className="text-xs text-muted-foreground">Not used in any assessments yet.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {detail.usages.map((u) => (
                  <li key={u.id} className="rounded-lg border border-border bg-surface-table p-2.5">
                    <p className="font-semibold text-foreground">{u.assessment.title}</p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <Badge tone={u.assessment.isPublished ? 'green' : 'amber'}>
                        {u.assessment.isPublished ? 'Published' : 'Draft'}
                      </Badge>
                      {u.assessment.resultsReleased && <Badge tone="purple">Released</Badge>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {detail.similarQuestions.length > 0 && (
            <div className="card space-y-2 border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/30 p-5">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4" /> Similar Questions ({detail.similarQuestions.length})
              </h3>
              <ul className="space-y-2 text-xs">
                {detail.similarQuestions.map((s) => (
                  <li key={s.id} className="rounded bg-card p-2.5 border border-amber-200/70 dark:border-amber-800/60">
                    <Badge tone="amber">{s.matchType} · {Math.round(s.similarity * 100)}%</Badge>
                    <Link
                      href={`/instructor/question-bank/${s.id}`}
                      className="mt-1 block font-medium text-foreground hover:underline"
                    >
                      {s.prompt}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Version History & Compare */}
      <div className="card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <History className="h-5 w-5 text-primary" />
            Version History ({detail.versions.length})
          </h2>
          {detail.versions.length >= 2 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select value={compareA} onChange={(e) => setCompareA(e.target.value)} className="input w-28 py-1 text-xs">
                {detail.versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.versionNumber}
                  </option>
                ))}
              </select>
              <span className="text-muted-foreground">vs</span>
              <select value={compareB} onChange={(e) => setCompareB(e.target.value)} className="input w-28 py-1 text-xs">
                {detail.versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.versionNumber}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Side-by-Side Comparison */}
        {vA && vB && vA.id !== vB.id && (
          <div className="grid gap-3 rounded-lg border border-brand-200 bg-surface-subtle/50 p-4 md:grid-cols-2 text-xs">
            {[vA, vB].map((v, i) => {
              const other = i === 0 ? vB : vA;
              const promptDiff = v.prompt !== other.prompt;
              const ansDiff = v.correctIndex !== other.correctIndex;
              const diffDiff = v.difficulty !== other.difficulty;
              return (
                <div key={v.id} className="rounded-lg border border-border bg-card p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <Badge tone={i === 1 ? 'purple' : 'slate'}>Version v{v.versionNumber}</Badge>
                    <span className="text-muted-foreground">{new Date(v.createdAt).toLocaleString()}</span>
                  </div>
                  <p className={`rounded p-1.5 font-medium ${promptDiff ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200' : 'text-foreground'}`}>
                    {v.prompt}
                  </p>
                  <ul className="space-y-1">
                    {v.options.map((opt, idx) => (
                      <li
                        key={idx}
                        className={`rounded px-2 py-1 ${
                          opt !== other.options[idx] ? 'bg-amber-50 dark:bg-amber-950/40' : ''
                        } ${idx === v.correctIndex ? 'font-semibold text-emerald-800 dark:text-emerald-300' : 'text-muted-foreground'}`}
                      >
                        {String.fromCharCode(65 + idx)}. {opt}
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <span className={`rounded px-1.5 py-0.5 ${ansDiff ? 'bg-amber-100 font-semibold' : 'bg-surface-subtle'}`}>
                      Correct: {String.fromCharCode(65 + v.correctIndex)}
                    </span>
                    <span className={`rounded px-1.5 py-0.5 ${diffDiff ? 'bg-amber-100 font-semibold' : 'bg-surface-subtle'}`}>
                      {v.difficulty}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <ul className="divide-y divide-border">
          {detail.versions.map((v) => (
            <li key={v.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={v.versionNumber === detail.currentVersion ? 'purple' : 'slate'}>
                    v{v.versionNumber}
                  </Badge>
                  <span className="font-medium text-foreground">{v.changeNote || 'Updated'}</span>
                  {v.versionNumber === detail.currentVersion && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Current
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  By {v.changedBy.name} · {new Date(v.createdAt).toLocaleString()} · {v.difficulty}
                </p>
              </div>
              {!detail.isLocked && v.versionNumber !== detail.currentVersion && (
                <button onClick={() => handleRestore(v)} className="btn-secondary px-2.5 py-1 text-xs">
                  <RotateCcw className="h-3.5 w-3.5" /> Restore as v{detail.currentVersion + 1}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
