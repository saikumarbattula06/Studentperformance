'use client';

import { Wand2 } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface CourseCtx {
  id: string;
  code: string;
  title: string;
  topics: Array<{ id: string; title: string }>;
}

export default function ExamGeneratorPage() {
  const [courses, setCourses] = useState<CourseCtx[]>([]);
  const [courseId, setCourseId] = useState('');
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

  const load = useCallback(async () => {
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

  useEffect(() => {
    load();
  }, [load]);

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
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
          <Wand2 className="h-6 w-6 text-indigo-600" />
          AI Exam Paper Generator
        </h1>
        <p className="text-sm text-slate-600">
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

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">Difficulty Distribution</p>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label">Easy</label>
              <input type="number" min={0} value={easy} onChange={(e) => setEasy(Number(e.target.value))} className="input" />
            </div>
            <div>
              <label className="label">Medium</label>
              <input type="number" min={0} value={medium} onChange={(e) => setMedium(Number(e.target.value))} className="input" />
            </div>
            <div>
              <label className="label">Hard</label>
              <input type="number" min={0} value={hard} onChange={(e) => setHard(Number(e.target.value))} className="input" />
            </div>
          </div>
        </div>

        <div>
          <label className="label">Exam Instructions</label>
          <textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} className="input" />
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={busy || !courseId} className="btn-primary">
            <Wand2 className="h-4 w-4" />
            {busy ? 'Generating...' : 'Generate Draft Exam Paper(s)'}
          </button>
        </div>
      </form>
    </div>
  );
}
