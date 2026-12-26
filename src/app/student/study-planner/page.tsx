'use client';

import { CalendarClock, CheckCircle2, Circle, Plus, Sparkles, Trash2 } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface CourseOpt {
  id: string;
  code: string;
  title: string;
}

interface PlanItem {
  id: string;
  title: string;
  description: string;
  scheduledDate: string;
  durationMinutes: number;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  targetScore: number | null;
  itemType: string;
  isCompleted: boolean;
}

interface StudyPlan {
  id: string;
  title: string;
  goal: string;
  weeklyHours: number;
  source: string;
  totalItems: number;
  completedItems: number;
  completionRate: number;
  course: { id: string; code: string; title: string } | null;
  items: PlanItem[];
}

export default function StudyPlannerPage() {
  const [plans, setPlans] = useState<StudyPlan[]>([]);
  const [courses, setCourses] = useState<CourseOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [courseId, setCourseId] = useState('');
  const [goal, setGoal] = useState('Master weak topics and prepare for upcoming exams');
  const [weeklyHours, setWeeklyHours] = useState(6);
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pRes, cRes] = await Promise.all([
        apiFetch<{ plans: StudyPlan[] }>('/api/study-plans'),
        apiFetch<{ courses: CourseOpt[] }>('/api/student/courses'),
      ]);
      setPlans(pRes.plans);
      setCourses(cRes.courses);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load study plans');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ generatorMode: string }>('/api/study-plans/generate', {
        method: 'POST',
        body: { courseId: courseId || null, goal: goal.trim(), weeklyHours },
      });
      setNotice(`Study plan created (${res.generatorMode === 'AI' ? 'AI-assisted' : 'grounded schedule'}) with zero PII shared.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate study plan');
    } finally {
      setGenerating(false);
    }
  };

  const toggleItem = async (itemId: string) => {
    try {
      await apiFetch(`/api/study-plans/items/${itemId}/toggle`, { method: 'PATCH' });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update task');
    }
  };

  const deletePlan = async (planId: string) => {
    if (!confirm('Delete this study plan?')) return;
    try {
      await apiFetch(`/api/study-plans/${planId}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete plan');
    }
  };

  if (loading) return <LoadingState label="Loading your study planner..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <CalendarClock className="h-6 w-6 text-primary" />
          AI Personalized Study Planner
        </h1>
        <p className="text-sm text-muted-foreground">
          Generated strictly from your released academic results and course materials — zero personal data sent to AI.
        </p>
      </div>

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={load} />}

      <form onSubmit={handleGenerate} className="card space-y-3 border-brand-200 bg-surface-subtle/50 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Sparkles className="h-4 w-4 text-primary" />
          Generate 7-Day Study Plan
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="input">
            <option value="">All Enrolled Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
          <input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Your study goal..." className="input" />
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              max={40}
              value={weeklyHours}
              onChange={(e) => setWeeklyHours(Number(e.target.value))}
              className="input w-24"
              aria-label="Weekly hours"
            />
            <button type="submit" disabled={generating} className="btn-primary flex-1 text-xs">
              <Plus className="h-4 w-4" />
              {generating ? 'Generating...' : 'Generate Plan'}
            </button>
          </div>
        </div>
      </form>

      {plans.length === 0 ? (
        <EmptyState title="No study plans yet" description="Generate your first personalized 7-day study schedule above." />
      ) : (
        <div className="space-y-4">
          {plans.map((p) => (
            <div key={p.id} className="card space-y-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-foreground">{p.title}</h2>
                    {p.course && <Badge tone="blue">{p.course.code}</Badge>}
                    <Badge tone="purple">{p.weeklyHours} hrs/wk</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{p.goal}</p>
                </div>
                <button onClick={() => deletePlan(p.id)} className="btn-danger px-2 py-1 text-xs">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs font-medium text-muted-foreground">
                  <span>Progress: {p.completedItems}/{p.totalItems} tasks</span>
                  <span>{p.completionRate}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                  <div
                    className="h-full rounded-full bg-brand-600 transition-all"
                    style={{ width: `${p.completionRate}%` }}
                  />
                </div>
              </div>

              <ul className="divide-y divide-border">
                {p.items.map((it) => (
                  <li key={it.id} className="flex items-start gap-3 py-3">
                    <button
                      type="button"
                      onClick={() => toggleItem(it.id)}
                      className="mt-0.5 text-primary hover:opacity-80"
                      aria-label={it.isCompleted ? 'Mark incomplete' : 'Mark complete'}
                    >
                      {it.isCompleted ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <Circle className="h-5 w-5 text-slate-300" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`text-sm font-medium ${it.isCompleted ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                          {it.title}
                        </span>
                        <Badge tone={it.priority === 'HIGH' ? 'red' : it.priority === 'MEDIUM' ? 'amber' : 'slate'}>
                          {it.priority}
                        </Badge>
                        <Badge tone="slate">{it.durationMinutes} min</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">{it.description}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Scheduled: {new Date(it.scheduledDate).toLocaleDateString()}
                        {it.targetScore ? ` · Target: ${it.targetScore}%` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
