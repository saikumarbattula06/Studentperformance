'use client';

import { AlertTriangle, CheckCircle2, Wand2 } from 'lucide-react';
import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { Difficulty } from '@/lib/types';

interface CourseCtx {
  id: string;
  code: string;
  title: string;
  topics: Array<{ id: string; title: string }>;
}

interface PoolCounts {
  EASY: number;
  MEDIUM: number;
  HARD: number;
  total: number;
}

export default function ExamGeneratorPage() {
  const [courses, setCourses] = useState<CourseCtx[]>([]);
  const [courseId, setCourseId] = useState('');
  const [pool, setPool] = useState<PoolCounts>({ EASY: 0, MEDIUM: 0, HARD: 0, total: 0 });
  const [poolLoading, setPoolLoading] = useState(false);

  const [title, setTitle] = useState('Structured Midterm Exam');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [totalMarks, setTotalMarks] = useState(10);
  const [passingMarks, setPassingMarks] = useState(4);
  const [easy, setEasy] = useState(1);
  const [medium, setMedium] = useState(1);
  const [hard, setHard] = useState(1);
  const [versionsCount, setVersionsCount] = useState(1);
  const [instructions, setInstructions] = useState('Answer all questions carefully. Time is enforced by the server.');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ courses: CourseCtx[] }>('/api/question-bank/courses');
      setCourses(res.courses);
      if (res.courses.length > 0) setCourseId(res.courses[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load courses');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPool = useCallback(async (cId: string) => {
    if (!cId) return;
    setPoolLoading(true);
    try {
      const res = await apiFetch<{ questions: Array<{ difficulty: Difficulty }> }>(
        `/api/question-bank/questions?courseId=${encodeURIComponent(cId)}&status=APPROVED&limit=100`
      );
      const counts: PoolCounts = { EASY: 0, MEDIUM: 0, HARD: 0, total: res.questions.length };
      for (const q of res.questions) {
        counts[q.difficulty] += 1;
      }
      setPool(counts);
      // Auto-clamp defaults nicely so instructors can generate right away
      setEasy((prev) => Math.min(prev, counts.EASY));
      setMedium((prev) => Math.min(prev, counts.MEDIUM));
      setHard((prev) => Math.min(prev, counts.HARD));
    } catch {
      setPool({ EASY: 0, MEDIUM: 0, HARD: 0, total: 0 });
    } finally {
      setPoolLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  useEffect(() => {
    if (courseId) loadPool(courseId);
  }, [courseId, loadPool]);

  const shortfall =
    easy > pool.EASY || medium > pool.MEDIUM || hard > pool.HARD || easy + medium + hard === 0;

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/ai-assistant/exam-paper', {
        method: 'POST',
        body: {
          courseId,
          title,
          instructions,
          durationMinutes: Number(durationMinutes),
          totalMarks: Number(totalMarks),
          passingMarks: Number(passingMarks),
          difficultyDistribution: { EASY: Number(easy), MEDIUM: Number(medium), HARD: Number(hard) },
          versionsCount: Number(versionsCount),
        },
      });
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not generate exam paper');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState label="Loading exam generator..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <Wand2 className="h-6 w-6 text-primary" />
          AI Exam Paper Generator
        </h1>
        <p className="text-sm text-muted-foreground">
          Assemble balanced draft examination papers (and shuffled Set A/B/C versions) from approved questions with immutable snapshots.
        </p>
      </div>

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} />}

      <form onSubmit={handleGenerate} className="card space-y-4 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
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
            <label className="label">Exam Title</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="input" />
          </div>
        </div>

        {/* Live approved question pool */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-200 bg-brand-50/50 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-brand-950">
              {poolLoading ? 'Checking approved pool...' : `Available APPROVED Questions (${pool.total}):`}
            </span>
            <Badge tone={pool.EASY > 0 ? 'green' : 'slate'}>EASY: {pool.EASY}</Badge>
            <Badge tone={pool.MEDIUM > 0 ? 'blue' : 'slate'}>MEDIUM: {pool.MEDIUM}</Badge>
            <Badge tone={pool.HARD > 0 ? 'purple' : 'slate'}>HARD: {pool.HARD}</Badge>
          </div>
          <Link href="/instructor/question-bank" className="font-medium text-primary hover:underline">
            + Add / Approve Questions
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label className="label">Duration (min)</label>
            <input type="number" min={5} max={300} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} className="input" />
          </div>
          <div>
            <label className="label">Total Marks</label>
            <input type="number" min={1} value={totalMarks} onChange={(e) => setTotalMarks(Number(e.target.value))} className="input" />
          </div>
          <div>
            <label className="label">Passing Marks</label>
            <input type="number" min={0} value={passingMarks} onChange={(e) => setPassingMarks(Number(e.target.value))} className="input" />
          </div>
          <div>
            <label className="label">Paper Versions (Sets)</label>
            <select value={versionsCount} onChange={(e) => setVersionsCount(Number(e.target.value))} className="input">
              <option value={1}>1 Version</option>
              <option value={2}>2 Versions (Set A, B)</option>
              <option value={3}>3 Versions (Set A, B, C)</option>
            </select>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-surface-table p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Difficulty Distribution</p>
            <span className="text-xs text-muted-foreground">Total selected: {easy + medium + hard} question(s)</span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label">Easy (max {pool.EASY})</label>
              <input type="number" min={0} value={easy} onChange={(e) => setEasy(Number(e.target.value))} className="input" />
            </div>
            <div>
              <label className="label">Medium (max {pool.MEDIUM})</label>
              <input type="number" min={0} value={medium} onChange={(e) => setMedium(Number(e.target.value))} className="input" />
            </div>
            <div>
              <label className="label">Hard (max {pool.HARD})</label>
              <input type="number" min={0} value={hard} onChange={(e) => setHard(Number(e.target.value))} className="input" />
            </div>
          </div>
          {shortfall ? (
            <p className="flex items-center gap-1.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Requested counts exceed available APPROVED questions (or total is 0). Lower the numbers or approve more questions in the Question Bank.
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Ready to generate balanced exam paper(s) with immutable snapshots.
            </p>
          )}
        </div>

        <div>
          <label className="label">Exam Instructions</label>
          <textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} className="input" />
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={busy || !courseId || shortfall} className="btn-primary">
            <Wand2 className="h-4 w-4" />
            {busy ? 'Generating...' : 'Generate Draft Exam Paper(s)'}
          </button>
        </div>
      </form>
    </div>
  );
}
