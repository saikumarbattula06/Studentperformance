'use client';

import { ArrowLeft, Users } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { AssessmentsTab } from '@/components/instructor/AssessmentsTab';
import { QuestionBankTab } from '@/components/instructor/QuestionBankTab';
import { TopicsMaterialsTab, type TopicItem } from '@/components/instructor/TopicsMaterialsTab';
import { ErrorState, LoadingState } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface CourseDetail {
  id: string;
  code: string;
  title: string;
  description: string;
  isActive: boolean;
  enrollments: Array<{
    id: string;
    enrolledAt: string;
    student: { id: string; name: string; email: string; isActive: boolean };
  }>;
  topics: TopicItem[];
  assessments: Array<{
    id: string;
    title: string;
    durationMinutes: number;
    passingMarks: number;
    isPublished: boolean;
    resultsReleased: boolean;
    _count: { questions: number; attempts: number };
  }>;
}

export default function InstructorCourseDetailPage() {
  const params = useParams<{ courseId: string }>();
  const courseId = params?.courseId ?? '';

  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'topics' | 'questions' | 'assessments' | 'students'>('topics');

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<{ course: CourseDetail }>(`/api/instructor/courses/${courseId}`);
      setCourse(data.course);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load course');
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading course..." />;
  if (error || !course) return <ErrorState message={error || 'Course not found'} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/instructor/courses"
          className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Courses
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="blue">{course.code}</Badge>
          <h1 className="text-2xl font-bold text-foreground">{course.title}</h1>
        </div>
        {course.description && <p className="mt-1 text-sm text-muted-foreground">{course.description}</p>}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-2">
        {[
          { id: 'topics', label: `Topics & Materials (${course.topics.length})` },
          { id: 'questions', label: 'Question Bank & AI' },
          { id: 'assessments', label: `Assessments (${course.assessments.length})` },
          { id: 'students', label: `Enrolled Students (${course.enrollments.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              tab === t.id
                ? 'bg-brand-600 text-white'
                : 'text-muted-foreground hover:bg-surface-subtle hover:text-foreground'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'topics' && (
        <TopicsMaterialsTab courseId={course.id} topics={course.topics} onChanged={load} />
      )}
      {tab === 'questions' && (
        <QuestionBankTab courseId={course.id} topics={course.topics} onChanged={load} />
      )}
      {tab === 'assessments' && (
        <AssessmentsTab courseId={course.id} assessments={course.assessments} onChanged={load} />
      )}
      {tab === 'students' && (
        <div className="card p-5">
          {course.enrollments.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No students enrolled yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {course.enrollments.map((en) => (
                <li key={en.id} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <div className="rounded-full bg-surface-subtle p-2 text-muted-foreground">
                      <Users className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">{en.student.name}</p>
                      <p className="text-xs text-muted-foreground">{en.student.email}</p>
                    </div>
                  </div>
                  <Badge tone={en.student.isActive ? 'green' : 'red'}>
                    {en.student.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
