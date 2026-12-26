'use client';

import { CheckCircle2, Loader2, Pencil, Plus, Sparkles, Trash2, X, XCircle } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { Difficulty, QuestionSource, QuestionStatus } from '@/lib/types';
import type { TopicItem } from './TopicsMaterialsTab';

export interface QuestionItem {
  id: string;
  topicId: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: Difficulty;
  source: QuestionSource;
  status: QuestionStatus;
  topic: { id: string; title: string };
  _count?: { assessmentQuestions: number };
}

const statusTone = {
  DRAFT: 'amber',
  APPROVED: 'green',
  REJECTED: 'red',
} as const;

export function QuestionBankTab({
  courseId,
  topics,
  onChanged,
}: {
  courseId: string;
  topics: TopicItem[];
  onChanged: () => Promise<void>;
}) {
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(null);

  const [filterTopic, setFilterTopic] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterDifficulty, setFilterDifficulty] = useState('');

  // AI generation form
  const [aiTopicId, setAiTopicId] = useState('');
  const [aiMaterialId, setAiMaterialId] = useState('');
  const [aiDifficulty, setAiDifficulty] = useState<Difficulty>('MEDIUM');
  const [aiCount, setAiCount] = useState(3);
  const [aiCustomText, setAiCustomText] = useState('');
  const [generating, setGenerating] = useState(false);

  // Manual / edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<QuestionItem | null>(null);
  const [qForm, setQForm] = useState({
    topicId: '',
    prompt: '',
    options: ['', '', '', ''],
    correctIndex: 0,
    explanation: '',
    difficulty: 'MEDIUM' as Difficulty,
    status: 'APPROVED' as QuestionStatus,
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!aiTopicId && topics.length > 0) setAiTopicId(topics[0].id);
  }, [topics, aiTopicId]);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterTopic) params.set('topicId', filterTopic);
      if (filterStatus) params.set('status', filterStatus);
      if (filterDifficulty) params.set('difficulty', filterDifficulty);
      const data = await apiFetch<{ questions: QuestionItem[] }>(
        `/api/instructor/courses/${courseId}/questions?${params.toString()}`
      );
      setQuestions(data.questions);
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to load questions' });
    } finally {
      setLoading(false);
    }
  }, [courseId, filterTopic, filterStatus, filterDifficulty]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  const selectedAiTopic = topics.find((t) => t.id === aiTopicId);
  const textMaterials = (selectedAiTopic?.materials || []).filter((m) => m.type === 'TEXT');

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    if (!aiTopicId) return;
    setGenerating(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ message: string; count: number }>(
        `/api/instructor/topics/${aiTopicId}/questions/generate`,
        {
          method: 'POST',
          body: {
            difficulty: aiDifficulty,
            count: aiCount,
            materialId: aiMaterialId || null,
            materialText: aiCustomText.trim() || undefined,
          },
        }
      );
      setNotice({ tone: 'success', text: res.message });
      setAiCustomText('');
      await loadQuestions();
      await onChanged();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'AI generation failed' });
    } finally {
      setGenerating(false);
    }
  };

  const openCreateManual = () => {
    setEditing(null);
    setQForm({
      topicId: topics[0]?.id || '',
      prompt: '',
      options: ['', '', '', ''],
      correctIndex: 0,
      explanation: '',
      difficulty: 'MEDIUM',
      status: 'APPROVED',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (q: QuestionItem) => {
    setEditing(q);
    setQForm({
      topicId: q.topicId,
      prompt: q.prompt,
      options: [...q.options],
      correctIndex: q.correctIndex,
      explanation: q.explanation || '',
      difficulty: q.difficulty,
      status: q.status,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveQuestion = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        prompt: qForm.prompt.trim(),
        options: qForm.options.map((o) => o.trim()),
        correctIndex: qForm.correctIndex,
        explanation: qForm.explanation.trim(),
        difficulty: qForm.difficulty,
        status: qForm.status,
      };
      if (editing) {
        await apiFetch(`/api/instructor/questions/${editing.id}`, { method: 'PATCH', body: payload });
        setNotice({ tone: 'success', text: 'Question updated.' });
      } else {
        await apiFetch(`/api/instructor/topics/${qForm.topicId}/questions`, { method: 'POST', body: payload });
        setNotice({ tone: 'success', text: 'Question added to bank.' });
      }
      setModalOpen(false);
      await loadQuestions();
      await onChanged();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save question');
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (id: string, status: QuestionStatus) => {
    setNotice(null);
    try {
      await apiFetch(`/api/instructor/questions/${id}/status`, { method: 'PATCH', body: { status } });
      setNotice({ tone: 'success', text: `Question marked as ${status}.` });
      await loadQuestions();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Status update failed' });
    }
  };

  const deleteQuestion = async (id: string) => {
    if (!confirm('Delete this question?')) return;
    setNotice(null);
    try {
      await apiFetch(`/api/instructor/questions/${id}`, { method: 'DELETE' });
      setNotice({ tone: 'success', text: 'Question deleted.' });
      await loadQuestions();
      await onChanged();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not delete question' });
    }
  };

  if (topics.length === 0) {
    return (
      <EmptyState
        title="Add a topic first"
        description="Questions must belong to a topic. Go to Topics & Materials to create one."
      />
    );
  }

  return (
    <div className="space-y-6">
      {notice && (
        <NoticeBanner tone={notice.tone} message={notice.text} onClose={() => setNotice(null)} />
      )}

      {/* AI Generator */}
      <form onSubmit={handleGenerate} className="card space-y-4 border-brand-200 bg-surface-subtle/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground">AI MCQ Generator (saved as DRAFT)</h3>
          </div>
          <button type="button" onClick={openCreateManual} className="btn-secondary text-xs">
            <Plus className="h-3.5 w-3.5" />
            Add Manual MCQ
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="label">Topic</label>
            <select
              value={aiTopicId}
              onChange={(e) => {
                setAiTopicId(e.target.value);
                setAiMaterialId('');
              }}
              className="input"
            >
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Difficulty</label>
            <select
              value={aiDifficulty}
              onChange={(e) => setAiDifficulty(e.target.value as Difficulty)}
              className="input"
            >
              <option value="EASY">Easy</option>
              <option value="MEDIUM">Medium</option>
              <option value="HARD">Hard</option>
            </select>
          </div>
          <div>
            <label className="label">Count</label>
            <input
              type="number"
              min={1}
              max={10}
              value={aiCount}
              onChange={(e) => setAiCount(Number(e.target.value))}
              className="input"
            />
          </div>
          <div>
            <label className="label">Reference Material</label>
            <select
              value={aiMaterialId}
              onChange={(e) => setAiMaterialId(e.target.value)}
              className="input"
            >
              <option value="">None (use topic)</option>
              {textMaterials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <textarea
          rows={2}
          value={aiCustomText}
          onChange={(e) => setAiCustomText(e.target.value)}
          placeholder="Optional: paste extra study text here to generate questions directly from it..."
          className="input"
        />

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            Generated MCQs are strictly validated (4 options, 1 correct) and saved as DRAFT for review.
          </p>
          <button type="submit" disabled={generating} className="btn-primary shrink-0">
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {generating ? 'Generating...' : 'Generate MCQs'}
          </button>
        </div>
      </form>

      {/* Filters */}
      <div className="card grid gap-3 p-4 sm:grid-cols-3">
        <select value={filterTopic} onChange={(e) => setFilterTopic(e.target.value)} className="input">
          <option value="">All topics</option>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="input">
          <option value="">All statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <select value={filterDifficulty} onChange={(e) => setFilterDifficulty(e.target.value)} className="input">
          <option value="">All difficulties</option>
          <option value="EASY">Easy</option>
          <option value="MEDIUM">Medium</option>
          <option value="HARD">Hard</option>
        </select>
      </div>

      {loading ? (
        <LoadingState label="Loading questions..." />
      ) : questions.length === 0 ? (
        <EmptyState
          title="No questions found"
          description="Generate MCQs with AI or add one manually."
        />
      ) : (
        <div className="space-y-3">
          {questions.map((q) => (
            <div key={q.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={statusTone[q.status]}>{q.status}</Badge>
                  <Badge tone="slate">{q.topic.title}</Badge>
                  <Badge tone="blue">{q.difficulty}</Badge>
                  <Badge tone={q.source === 'AI' ? 'purple' : 'slate'}>{q.source}</Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {q.status !== 'APPROVED' && (
                    <button
                      onClick={() => updateStatus(q.id, 'APPROVED')}
                      className="btn-secondary px-2.5 py-1 text-xs text-emerald-800 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve
                    </button>
                  )}
                  {q.status !== 'REJECTED' && (
                    <button
                      onClick={() => updateStatus(q.id, 'REJECTED')}
                      className="btn-secondary px-2.5 py-1 text-xs text-red-700 dark:text-red-300"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  )}
                  <button onClick={() => openEdit(q)} className="btn-secondary px-2.5 py-1 text-xs">
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button onClick={() => deleteQuestion(q.id)} className="btn-danger px-2 py-1 text-xs">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <p className="mt-3 text-sm font-medium text-foreground">{q.prompt}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {q.options.map((opt, idx) => (
                  <div
                    key={idx}
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      idx === q.correctIndex
                        ? 'border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 font-medium text-emerald-800 dark:text-emerald-300'
                        : 'border-border bg-surface-table text-muted-foreground'
                    }`}
                  >
                    <span className="mr-1.5 font-semibold">{String.fromCharCode(65 + idx)}.</span>
                    {opt}
                  </div>
                ))}
              </div>
              {q.explanation && (
                <p className="mt-2 text-xs text-muted-foreground">
                  <span className="font-semibold">Explanation:</span> {q.explanation}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="card max-h-[90vh] w-full max-w-xl overflow-y-auto p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">
                {editing ? 'Edit Question' : 'Add Manual MCQ'}
              </h2>
              <button onClick={() => setModalOpen(false)} className="rounded p-1 text-muted-foreground hover:bg-surface-subtle">
                <X className="h-4 w-4" />
              </button>
            </div>
            {formError && (
              <div className="mb-4">
                <NoticeBanner tone="error" message={formError} />
              </div>
            )}
            <form onSubmit={handleSaveQuestion} className="space-y-4">
              {!editing && (
                <div>
                  <label className="label">Topic</label>
                  <select
                    value={qForm.topicId}
                    onChange={(e) => setQForm({ ...qForm, topicId: e.target.value })}
                    className="input"
                  >
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="label">Question Prompt</label>
                <textarea
                  required
                  rows={2}
                  value={qForm.prompt}
                  onChange={(e) => setQForm({ ...qForm, prompt: e.target.value })}
                  className="input"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {qForm.options.map((opt, idx) => (
                  <div key={idx}>
                    <label className="label">Option {String.fromCharCode(65 + idx)}</label>
                    <input
                      required
                      value={opt}
                      onChange={(e) => {
                        const next = [...qForm.options];
                        next[idx] = e.target.value;
                        setQForm({ ...qForm, options: next });
                      }}
                      className="input"
                    />
                  </div>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="label">Correct Option</label>
                  <select
                    value={qForm.correctIndex}
                    onChange={(e) => setQForm({ ...qForm, correctIndex: Number(e.target.value) })}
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
                    value={qForm.difficulty}
                    onChange={(e) => setQForm({ ...qForm, difficulty: e.target.value as Difficulty })}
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
                    value={qForm.status}
                    onChange={(e) => setQForm({ ...qForm, status: e.target.value as QuestionStatus })}
                    className="input"
                  >
                    <option value="DRAFT">Draft</option>
                    <option value="APPROVED">Approved</option>
                    <option value="REJECTED">Rejected</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Explanation (shown after results release)</label>
                <textarea
                  rows={2}
                  value={qForm.explanation}
                  onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })}
                  className="input"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
