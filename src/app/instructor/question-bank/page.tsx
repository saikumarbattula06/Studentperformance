'use client';

import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  Lock,
  Pencil,
  Plus,
  Search,
  Shuffle,
  Tag,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { QuestionBankNav } from '@/components/question-bank/QuestionBankNav';
import { RandomSelectModal } from '@/components/question-bank/RandomSelectModal';
import { TagBadge } from '@/components/question-bank/TagBadge';
import { TagManagerModal } from '@/components/question-bank/TagManagerModal';
import type {
  QbCourseContext,
  QbDuplicateMatch,
  QbQuestion,
} from '@/components/question-bank/types';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError, downloadCsv } from '@/lib/api';
import type { Difficulty, QuestionStatus } from '@/lib/types';

const STATUS_TONE = {
  DRAFT: 'amber',
  APPROVED: 'green',
  REJECTED: 'red',
} as const;

export default function QuestionBankPage() {
  const [courses, setCourses] = useState<QbCourseContext[]>([]);
  const [questions, setQuestions] = useState<QbQuestion[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [courseId, setCourseId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [status, setStatus] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'usage'>('newest');
  const [page, setPage] = useState(1);

  // Selection & Bulk Reuse
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [reuseAssessmentId, setReuseAssessmentId] = useState('');
  const [reuseMarks, setReuseMarks] = useState(1);
  const [reusing, setReusing] = useState(false);

  // Modals
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [randomModalOpen, setRandomModalOpen] = useState(false);
  const [previewQ, setPreviewQ] = useState<QbQuestion | null>(null);

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<QbQuestion | null>(null);
  const [formCourseId, setFormCourseId] = useState('');
  const [formTopicId, setFormTopicId] = useState('');
  const [formPrompt, setFormPrompt] = useState('');
  const [formOptions, setFormOptions] = useState(['', '', '', '']);
  const [formCorrectIndex, setFormCorrectIndex] = useState(0);
  const [formExplanation, setFormExplanation] = useState('');
  const [formDifficulty, setFormDifficulty] = useState<Difficulty>('MEDIUM');
  const [formStatus, setFormStatus] = useState<QuestionStatus>('DRAFT');
  const [formTagIds, setFormTagIds] = useState<string[]>([]);
  const [formChangeNote, setFormChangeNote] = useState('');
  const [dupThreshold, setDupThreshold] = useState(0.72);
  const [dupMatches, setDupMatches] = useState<QbDuplicateMatch[]>([]);
  const [checkingDups, setCheckingDups] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadContext = useCallback(async () => {
    try {
      const data = await apiFetch<{ courses: QbCourseContext[] }>('/api/question-bank/courses');
      setCourses(data.courses);
    } catch {
      // surfaced in main load
    }
  }, []);

  const buildFilterParams = useCallback(
    (includePage = true) => {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (courseId) params.set('courseId', courseId);
      if (topicId) params.set('topicId', topicId);
      if (difficulty) params.set('difficulty', difficulty);
      if (status) params.set('status', status);
      if (selectedTagIds.length > 0) params.set('tagIds', selectedTagIds.join(','));
      params.set('sortBy', sortBy);
      if (includePage) {
        params.set('page', String(page));
        params.set('limit', '15');
      }
      return params.toString();
    },
    [search, courseId, topicId, difficulty, status, selectedTagIds, sortBy, page]
  );

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{
        questions: QbQuestion[];
        pagination: { page: number; limit: number; total: number; totalPages: number };
      }>(`/api/question-bank/questions?${buildFilterParams(true)}`);
      setQuestions(data.questions);
      setPagination(data.pagination);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load question bank');
    } finally {
      setLoading(false);
    }
  }, [buildFilterParams]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  useEffect(() => {
    const t = setTimeout(loadQuestions, 180);
    return () => clearTimeout(t);
  }, [loadQuestions]);

  const activeCourse = courses.find((c) => c.id === courseId);
  const availableTopics = activeCourse
    ? activeCourse.topics
    : courses.flatMap((c) => c.topics.map((t) => ({ ...t, title: `${c.code} · ${t.title}` })));
  const availableTags = activeCourse
    ? activeCourse.questionTags
    : courses.flatMap((c) => c.questionTags.map((t) => ({ ...t, name: `${c.code}:${t.name}` })));

  const formCourse = courses.find((c) => c.id === formCourseId);

  const openCreate = () => {
    const defaultC = courseId || courses[0]?.id || '';
    const cObj = courses.find((c) => c.id === defaultC);
    setEditing(null);
    setFormCourseId(defaultC);
    setFormTopicId(cObj?.topics[0]?.id || '');
    setFormPrompt('');
    setFormOptions(['', '', '', '']);
    setFormCorrectIndex(0);
    setFormExplanation('');
    setFormDifficulty('MEDIUM');
    setFormStatus('DRAFT');
    setFormTagIds([]);
    setFormChangeNote('');
    setDupMatches([]);
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (q: QbQuestion) => {
    setEditing(q);
    setFormCourseId(q.course.id);
    setFormTopicId(q.topicId);
    setFormPrompt(q.prompt);
    setFormOptions([...q.options]);
    setFormCorrectIndex(q.correctIndex);
    setFormExplanation(q.explanation || '');
    setFormDifficulty(q.difficulty);
    setFormStatus(q.status);
    setFormTagIds(q.tags.map((t) => t.id));
    setFormChangeNote('');
    setDupMatches([]);
    setFormError(null);
    setFormOpen(true);
  };

  const checkDuplicatesNow = async () => {
    if (formPrompt.trim().length < 5) return;
    setCheckingDups(true);
    try {
      const res = await apiFetch<{ matches: QbDuplicateMatch[] }>('/api/question-bank/check-duplicates', {
        method: 'POST',
        body: {
          prompt: formPrompt.trim(),
          courseId: formCourseId || undefined,
          excludeQuestionId: editing?.id,
          threshold: dupThreshold,
        },
      });
      setDupMatches(res.matches);
    } catch {
      // non-fatal
    } finally {
      setCheckingDups(false);
    }
  };

  const handleSave = async (e: FormEvent, ignoreDuplicates = false) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        topicId: formTopicId,
        prompt: formPrompt.trim(),
        options: formOptions.map((o) => o.trim()),
        correctIndex: formCorrectIndex,
        explanation: formExplanation.trim(),
        difficulty: formDifficulty,
        status: formStatus,
        tagIds: formTagIds,
        changeNote: formChangeNote.trim() || undefined,
        ignoreDuplicates,
      };
      if (editing) {
        await apiFetch(`/api/question-bank/questions/${editing.id}`, {
          method: 'PATCH',
          body: payload,
        });
        setNotice({ tone: 'success', text: 'Question updated (new version recorded).' });
      } else {
        await apiFetch('/api/question-bank/questions', {
          method: 'POST',
          body: payload,
        });
        setNotice({ tone: 'success', text: 'Question added to Question Bank.' });
      }
      setFormOpen(false);
      await Promise.all([loadQuestions(), loadContext()]);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DUPLICATE_WARNING') {
        const details = err.details as { duplicates?: QbDuplicateMatch[] } | undefined;
        setDupMatches(details?.duplicates ?? []);
        setFormError('Potential duplicate(s) detected below. Review matches and click "Save Anyway" if intentional.');
      } else {
        setFormError(err instanceof ApiError ? err.message : 'Could not save question');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleStatus = async (id: string, nextStatus: QuestionStatus) => {
    try {
      await apiFetch(`/api/question-bank/questions/${id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setNotice({ tone: 'success', text: `Question marked as ${nextStatus}.` });
      if (previewQ?.id === id) setPreviewQ({ ...previewQ, status: nextStatus });
      await loadQuestions();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Status update failed' });
    }
  };

  const handleClone = async (id: string) => {
    try {
      const res = await apiFetch<{ question: QbQuestion }>(`/api/question-bank/questions/${id}/clone`, {
        method: 'POST',
      });
      setNotice({ tone: 'success', text: `Cloned as editable DRAFT: "${res.question.prompt}".` });
      await loadQuestions();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Clone failed' });
    }
  };

  const handleDelete = async (q: QbQuestion) => {
    if (!confirm(`Delete question "${q.prompt.slice(0, 60)}"?`)) return;
    try {
      await apiFetch(`/api/instructor/questions/${q.id}`, { method: 'DELETE' });
      setNotice({ tone: 'success', text: 'Question deleted.' });
      setPickedIds((prev) => prev.filter((id) => id !== q.id));
      await loadQuestions();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not delete question' });
    }
  };

  const handleExport = async () => {
    try {
      const dateTag = new Date().toISOString().slice(0, 10);
      await downloadCsv(`/api/question-bank/export?${buildFilterParams(false)}`, `question-bank-${dateTag}.csv`);
      setNotice({ tone: 'success', text: 'Exported filtered questions to CSV.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'CSV export failed' });
    }
  };

  const togglePick = (id: string) => {
    setPickedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const draftAssessmentsForReuse = (() => {
    const pickedObjs = questions.filter((q) => pickedIds.includes(q.id));
    const uniqueCourses = new Set(pickedObjs.map((q) => q.course.id));
    if (uniqueCourses.size === 1) {
      const cId = [...uniqueCourses][0];
      return courses.find((c) => c.id === cId)?.assessments ?? [];
    }
    return [];
  })();

  const handleBulkReuse = async () => {
    if (!reuseAssessmentId || pickedIds.length === 0) return;
    setReusing(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/question-bank/reuse', {
        method: 'POST',
        body: { assessmentId: reuseAssessmentId, questionIds: pickedIds, marks: Number(reuseMarks) },
      });
      setNotice({ tone: 'success', text: res.message });
      setPickedIds([]);
      setReuseAssessmentId('');
      await Promise.all([loadQuestions(), loadContext()]);
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Reuse failed' });
    } finally {
      setReusing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Centralized Question Bank</h1>
          <p className="text-sm text-muted-foreground">
            Search, tag, detect duplicates, version-track, and reuse approved questions across assessments.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setTagModalOpen(true)} className="btn-secondary">
            <Tag className="h-4 w-4" /> Tags
          </button>
          <button onClick={() => setRandomModalOpen(true)} className="btn-secondary">
            <Shuffle className="h-4 w-4" /> Random Select
          </button>
          <button onClick={handleExport} className="btn-secondary">
            <Download className="h-4 w-4" /> Export CSV
          </button>
          <button onClick={openCreate} disabled={courses.length === 0} className="btn-primary">
            <Plus className="h-4 w-4" /> New Question
          </button>
        </div>
      </div>

      <QuestionBankNav />

      {notice && (
        <NoticeBanner tone={notice.tone} message={notice.text} onClose={() => setNotice(null)} />
      )}
      {error && <ErrorState message={error} onRetry={loadQuestions} />}

      {/* Filter Bar */}
      <div className="card space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search prompt, explanation, or tag..."
              className="input pl-9"
            />
          </div>
          <select
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value);
              setTopicId('');
              setSelectedTagIds([]);
              setPage(1);
            }}
            className="input"
          >
            <option value="">All Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
          <select
            value={topicId}
            onChange={(e) => {
              setTopicId(e.target.value);
              setPage(1);
            }}
            className="input"
          >
            <option value="">All Topics</option>
            {availableTopics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
          <select
            value={difficulty}
            onChange={(e) => {
              setDifficulty(e.target.value);
              setPage(1);
            }}
            className="input"
          >
            <option value="">All Difficulties</option>
            <option value="EASY">Easy</option>
            <option value="MEDIUM">Medium</option>
            <option value="HARD">Hard</option>
          </select>
          <div className="flex gap-2">
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="input"
            >
              <option value="">All Statuses</option>
              <option value="APPROVED">Approved</option>
              <option value="DRAFT">Draft</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Tags:</span>
            {availableTags.length === 0 ? (
              <span className="text-xs text-muted-foreground">No tags yet</span>
            ) : (
              availableTags.map((t) => {
                const active = selectedTagIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTagIds((prev) =>
                        prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                      );
                      setPage(1);
                    }}
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition ${
                      active
                        ? 'border-brand-600 bg-brand-600 text-white'
                        : 'border-border bg-surface-table text-muted-foreground hover:bg-surface-subtle'
                    }`}
                  >
                    #{t.name}
                  </button>
                );
              })
            )}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as 'newest' | 'oldest' | 'usage');
                setPage(1);
              }}
              className="input py-1 text-xs"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="usage">Most used</option>
            </select>
          </div>
        </div>
      </div>

      {/* Bulk Reuse Bar */}
      {pickedIds.length > 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-brand-300 bg-brand-50/70 p-4">
          <div className="text-sm font-medium text-brand-900">
            {pickedIds.length} question(s) selected
            {draftAssessmentsForReuse.length === 0 && (
              <span className="ml-2 text-xs font-normal text-primary">
                (Select approved questions from a single course with a draft assessment to bulk reuse.)
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {draftAssessmentsForReuse.length > 0 && (
              <>
                <select
                  value={reuseAssessmentId}
                  onChange={(e) => setReuseAssessmentId(e.target.value)}
                  className="input w-56 py-1.5 text-xs"
                >
                  <option value="">Choose draft assessment...</option>
                  {draftAssessmentsForReuse.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({a._count.questions} Q)
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0.5}
                  step="0.5"
                  value={reuseMarks}
                  onChange={(e) => setReuseMarks(Number(e.target.value))}
                  className="input w-20 py-1.5 text-xs"
                  aria-label="Marks per question"
                />
                <button
                  onClick={handleBulkReuse}
                  disabled={!reuseAssessmentId || reusing}
                  className="btn-primary px-3 py-1.5 text-xs"
                >
                  {reusing ? 'Adding...' : 'Add to Assessment'}
                </button>
              </>
            )}
            <button onClick={() => setPickedIds([])} className="btn-secondary px-3 py-1.5 text-xs">
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <LoadingState label="Loading questions..." />
      ) : questions.length === 0 ? (
        <EmptyState
          title="No matching questions"
          description="Try clearing filters, creating a new question, or bulk importing from CSV."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border text-sm">
              <thead className="bg-surface-table text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={questions.length > 0 && questions.every((q) => pickedIds.includes(q.id))}
                      onChange={(e) =>
                        setPickedIds(
                          e.target.checked
                            ? [...new Set([...pickedIds, ...questions.map((q) => q.id)])]
                            : pickedIds.filter((id) => !questions.some((q) => q.id === id))
                        )
                      }
                      className="rounded border-border text-primary"
                    />
                  </th>
                  <th className="px-4 py-3">Question</th>
                  <th className="px-4 py-3">Course / Topic</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Diff</th>
                  <th className="px-4 py-3">Ver / Uses</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {questions.map((q) => (
                  <tr key={q.id} className="hover:bg-surface-table/70">
                    <td className="px-4 py-3 align-top">
                      <input
                        type="checkbox"
                        checked={pickedIds.includes(q.id)}
                        onChange={() => togglePick(q.id)}
                        className="rounded border-border text-primary"
                      />
                    </td>
                    <td className="max-w-md px-4 py-3 align-top">
                      <Link
                        href={`/instructor/question-bank/${q.id}`}
                        className="font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {q.prompt}
                      </Link>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        {q.isLocked && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                            <Lock className="h-2.5 w-2.5" /> Published Lock
                          </span>
                        )}
                        <Badge tone={q.source === 'AI' ? 'purple' : 'slate'}>{q.source}</Badge>
                        {q.tags.map((t) => (
                          <TagBadge key={t.id} name={t.name} color={t.color} />
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top text-xs">
                      <Badge tone="blue">{q.course.code}</Badge>
                      <p className="mt-1 text-muted-foreground">{q.topic.title}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <Badge tone={STATUS_TONE[q.status]}>{q.status}</Badge>
                    </td>
                    <td className="px-4 py-3 align-top text-xs font-medium text-muted-foreground">{q.difficulty}</td>
                    <td className="px-4 py-3 align-top text-xs text-muted-foreground">
                      v{q.currentVersion} · {q.usageCount} use(s)
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => setPreviewQ(q)}
                          className="btn-secondary px-2 py-1 text-xs"
                          title="Preview"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {q.status !== 'APPROVED' && (
                          <button
                            onClick={() => handleStatus(q.id, 'APPROVED')}
                            className="btn-secondary px-2 py-1 text-xs text-emerald-800 dark:text-emerald-300"
                            title="Approve"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {q.isLocked ? (
                          <button
                            onClick={() => handleClone(q.id)}
                            className="btn-secondary px-2 py-1 text-xs text-primary"
                            title="Clone locked question as editable draft"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            onClick={() => openEdit(q)}
                            className="btn-secondary px-2 py-1 text-xs"
                            title="Edit"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(q)}
                          className="btn-danger px-2 py-1 text-xs"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-border bg-surface-table px-4 py-3 text-xs text-muted-foreground">
            <span>
              Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} total question(s))
            </span>
            <div className="flex gap-1.5">
              <button
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview Drawer/Modal */}
      {previewQ && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="card max-h-[85vh] w-full max-w-xl overflow-y-auto p-6 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="blue">{previewQ.course.code}</Badge>
                <Badge tone="slate">{previewQ.topic.title}</Badge>
                <Badge tone={STATUS_TONE[previewQ.status]}>{previewQ.status}</Badge>
                <Badge tone="purple">v{previewQ.currentVersion}</Badge>
              </div>
              <button onClick={() => setPreviewQ(null)} className="rounded p-1 text-muted-foreground hover:bg-surface-subtle">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-base font-semibold text-foreground">{previewQ.prompt}</p>
            <div className="mt-4 space-y-2">
              {previewQ.options.map((opt, idx) => (
                <div
                  key={idx}
                  className={`rounded-lg border px-3 py-2 text-sm ${
                    idx === previewQ.correctIndex
                      ? 'border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 font-medium text-emerald-800 dark:text-emerald-300'
                      : 'border-border bg-surface-table text-muted-foreground'
                  }`}
                >
                  <span className="mr-2 font-semibold">{String.fromCharCode(65 + idx)}.</span>
                  {opt}
                </div>
              ))}
            </div>
            {previewQ.explanation && (
              <p className="mt-3 rounded-lg bg-surface-table p-3 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">Explanation:</span> {previewQ.explanation}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-1.5">
              {previewQ.tags.map((t) => (
                <TagBadge key={t.id} name={t.name} color={t.color} />
              ))}
            </div>
            <div className="mt-5 flex flex-wrap justify-between gap-2 border-t border-border pt-4">
              <div className="flex gap-2">
                {previewQ.status !== 'APPROVED' && (
                  <button onClick={() => handleStatus(previewQ.id, 'APPROVED')} className="btn-secondary text-xs text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                  </button>
                )}
                {!previewQ.isLocked && previewQ.status !== 'REJECTED' && (
                  <button onClick={() => handleStatus(previewQ.id, 'REJECTED')} className="btn-secondary text-xs text-rose-700">
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                )}
              </div>
              <Link href={`/instructor/question-bank/${previewQ.id}`} className="btn-primary text-xs">
                Open Full Details & Versions
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Question Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="card max-h-[92vh] w-full max-w-2xl overflow-y-auto p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">
                {editing ? `Edit Question (v${editing.currentVersion} → v${editing.currentVersion + 1})` : 'Create Question'}
              </h2>
              <button onClick={() => setFormOpen(false)} className="rounded p-1 text-muted-foreground hover:bg-surface-subtle">
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4">
                <NoticeBanner tone="error" message={formError} />
              </div>
            )}

            <form onSubmit={(e) => handleSave(e, false)} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label">Course</label>
                  <select
                    disabled={Boolean(editing)}
                    value={formCourseId}
                    onChange={(e) => {
                      const nextC = e.target.value;
                      setFormCourseId(nextC);
                      setFormTopicId(courses.find((c) => c.id === nextC)?.topics[0]?.id || '');
                      setFormTagIds([]);
                    }}
                    className="input disabled:opacity-60"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Topic</label>
                  <select required value={formTopicId} onChange={(e) => setFormTopicId(e.target.value)} className="input">
                    {(formCourse?.topics ?? []).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="label mb-0">Question Prompt</label>
                  <button
                    type="button"
                    onClick={checkDuplicatesNow}
                    disabled={checkingDups || formPrompt.trim().length < 5}
                    className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                  >
                    {checkingDups ? 'Checking...' : `Check Duplicates (${Math.round(dupThreshold * 100)}%)`}
                  </button>
                </div>
                <textarea
                  required
                  rows={2}
                  value={formPrompt}
                  onChange={(e) => setFormPrompt(e.target.value)}
                  onBlur={checkDuplicatesNow}
                  className="input"
                />
                <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                  <span>Similarity threshold:</span>
                  <input
                    type="range"
                    min={0.4}
                    max={1}
                    step={0.02}
                    value={dupThreshold}
                    onChange={(e) => setDupThreshold(Number(e.target.value))}
                    className="w-28 accent-brand-600"
                  />
                  <span>{Math.round(dupThreshold * 100)}%</span>
                </div>
              </div>

              {dupMatches.length > 0 && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4" />
                    {dupMatches.length} potential duplicate(s) found
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {dupMatches.slice(0, 4).map((m) => (
                      <li key={m.id} className="rounded bg-card/80 px-2.5 py-1.5">
                        <span className="font-semibold">
                          [{m.matchType} · {Math.round(m.similarity * 100)}%]
                        </span>{' '}
                        {m.prompt}{' '}
                        <span className="text-muted-foreground">({m.courseCode} / {m.topicTitle})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                {formOptions.map((opt, idx) => (
                  <div key={idx}>
                    <label className="label">Option {String.fromCharCode(65 + idx)}</label>
                    <input
                      required
                      value={opt}
                      onChange={(e) => {
                        const next = [...formOptions];
                        next[idx] = e.target.value;
                        setFormOptions(next);
                      }}
                      className="input"
                    />
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="label">Correct Option</label>
                  <select value={formCorrectIndex} onChange={(e) => setFormCorrectIndex(Number(e.target.value))} className="input">
                    {[0, 1, 2, 3].map((i) => (
                      <option key={i} value={i}>
                        Option {String.fromCharCode(65 + i)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Difficulty</label>
                  <select value={formDifficulty} onChange={(e) => setFormDifficulty(e.target.value as Difficulty)} className="input">
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
                  </select>
                </div>
                <div>
                  <label className="label">Status</label>
                  <select value={formStatus} onChange={(e) => setFormStatus(e.target.value as QuestionStatus)} className="input">
                    <option value="DRAFT">Draft</option>
                    <option value="APPROVED">Approved</option>
                    <option value="REJECTED">Rejected</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="label">Explanation</label>
                <textarea rows={2} value={formExplanation} onChange={(e) => setFormExplanation(e.target.value)} className="input" />
              </div>

              {formCourse && formCourse.questionTags.length > 0 && (
                <div>
                  <label className="label">Assign Tags</label>
                  <div className="flex flex-wrap gap-1.5">
                    {formCourse.questionTags.map((t) => {
                      const active = formTagIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setFormTagIds((prev) =>
                              prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                            )
                          }
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            active
                              ? 'border-brand-600 bg-brand-600 text-white'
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

              <div>
                <label className="label">Version Change Note (optional)</label>
                <input
                  value={formChangeNote}
                  onChange={(e) => setFormChangeNote(e.target.value)}
                  placeholder="e.g. Clarified wording in option C"
                  className="input"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                {dupMatches.length > 0 && !editing && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={(e) => handleSave(e as unknown as FormEvent, true)}
                    className="btn-danger"
                  >
                    Save Anyway
                  </button>
                )}
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? 'Saving...' : editing ? 'Save New Version' : 'Create Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {tagModalOpen && (
        <TagManagerModal
          courses={courses}
          defaultCourseId={courseId || undefined}
          onClose={() => setTagModalOpen(false)}
          onChanged={async () => {
            await Promise.all([loadContext(), loadQuestions()]);
          }}
        />
      )}

      {randomModalOpen && (
        <RandomSelectModal
          courses={courses}
          defaultCourseId={courseId || undefined}
          onClose={() => setRandomModalOpen(false)}
          onCommitted={async () => {
            await Promise.all([loadContext(), loadQuestions()]);
          }}
        />
      )}
    </div>
  );
}
