'use client';

import { ArrowLeft, BookOpen, ExternalLink, FileText } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { MaterialType } from '@/lib/types';

interface StudentMaterial {
  id: string;
  title: string;
  type: MaterialType;
  content: string | null;
  url: string | null;
}

interface StudentTopic {
  id: string;
  title: string;
  description: string;
  orderIndex: number;
  materials: StudentMaterial[];
}

interface StudentCourseDetail {
  id: string;
  code: string;
  title: string;
  description: string;
  instructor: { id: string; name: string; email: string } | null;
  topics: StudentTopic[];
}

export default function StudentCourseDetailPage() {
  const params = useParams<{ courseId: string }>();
  const courseId = params.courseId;

  const [course, setCourse] = useState<StudentCourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ course: StudentCourseDetail }>(`/api/student/courses/${courseId}`);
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

  if (loading) return <LoadingState label="Loading course materials..." />;
  if (error || !course) return <ErrorState message={error || 'Course not found'} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/student/courses"
          className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Courses
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="blue">{course.code}</Badge>
          <h1 className="text-2xl font-bold text-slate-900">{course.title}</h1>
        </div>
        {course.description && <p className="mt-1 text-sm text-slate-600">{course.description}</p>}
        <p className="mt-2 text-xs text-slate-500">
          Instructor: {course.instructor ? `${course.instructor.name} (${course.instructor.email})` : 'TBA'}
        </p>
      </div>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">
          Topics & Study Materials ({course.topics.length})
        </h2>

        {course.topics.length === 0 ? (
          <EmptyState
            title="No study materials yet"
            description="Your instructor hasn't added any topics or materials to this course yet."
          />
        ) : (
          <div className="space-y-4">
            {course.topics.map((topic) => (
              <div key={topic.id} className="card p-5">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-brand-600" />
                  <h3 className="text-base font-semibold text-slate-900">{topic.title}</h3>
                </div>
                {topic.description && <p className="mt-1 text-sm text-slate-600">{topic.description}</p>}

                {topic.materials.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-400">No materials added to this topic yet.</p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {topic.materials.map((m) => (
                      <li key={m.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {m.type === 'LINK' ? (
                            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                          )}
                          <span className="text-sm font-medium text-slate-900">{m.title}</span>
                          <Badge tone={m.type === 'LINK' ? 'blue' : 'slate'}>{m.type}</Badge>
                        </div>
                        {m.type === 'TEXT' && m.content && (
                          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                            {m.content}
                          </p>
                        )}
                        {m.type === 'LINK' && m.url && (
                          <a
                            href={m.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1.5 inline-block break-all text-xs font-medium text-brand-600 hover:underline"
                          >
                            {m.url}
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
