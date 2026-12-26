'use client';

import { ArrowLeft, BookOpen, CheckCircle2, Clock, ExternalLink, FileText, Play } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { AttemptStatus, MaterialType } from '@/lib/types';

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

interface StudentAssessment {
  id: string;
  title: string;
  description: string;
  durationMinutes: number;
  passingMarks: number;
  resultsReleased: boolean;
  questionCount: number;
  attempt: {
    id: string;
    status: AttemptStatus;
    startedAt: string;
    expiresAt: string;
    submittedAt: string | null;
    score?: number | null;
    totalMarks?: number | null;
    percentage?: number | null;
    passed?: boolean | null;
  } | null;
}

interface StudentCourseDetail {
  id: string;
  code: string;
  title: string;
  description: string;
  instructor: { id: string; name: string; email: string } | null;
  topics: StudentTopic[];
  assessments: StudentAssessment[];
}

export default function StudentCourseDetailPage() {
  const params = useParams<{ courseId: string }>();
  const router = useRouter();
  const courseId = params?.courseId ?? '';

  const [course, setCourse] = useState<StudentCourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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

  const handleStart = async (assessmentId: string) => {
    if (startingId) return;
    setStartingId(assessmentId);
    setActionError(null);
    try {
      const data = await apiFetch<{ attempt: { id: string } }>(
        `/api/student/assessments/${assessmentId}/start`,
        { method: 'POST' }
      );
      router.push(`/student/assessments/${data.attempt.id}`);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not start assessment');
      setStartingId(null);
    }
  };

  if (loading) return <LoadingState label="Loading course materials..." />;
  if (error || !course) return <ErrorState message={error || 'Course not found'} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/student/courses"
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
        <p className="mt-2 text-xs text-muted-foreground">
          Instructor: {course.instructor ? `${course.instructor.name} (${course.instructor.email})` : 'TBA'}
        </p>
      </div>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-foreground">
          Published Assessments ({course.assessments.length})
        </h2>
        {actionError && (
          <NoticeBanner tone="error" message={actionError} onClose={() => setActionError(null)} />
        )}
        {course.assessments.length === 0 ? (
          <EmptyState
            title="No published assessments"
            description="Your instructor hasn't published any assessments for this course yet."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {course.assessments.map((a) => {
              const att = a.attempt;
              const isReleased = a.resultsReleased && att && att.status !== 'IN_PROGRESS';
              return (
                <div key={a.id} className="card flex flex-col justify-between p-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!att && <Badge tone="blue">Not Started</Badge>}
                      {att?.status === 'IN_PROGRESS' && <Badge tone="amber">In Progress</Badge>}
                      {att && att.status !== 'IN_PROGRESS' && (
                        <Badge tone={att.status === 'EXPIRED' ? 'red' : 'green'}>
                          {att.status === 'EXPIRED' ? 'Expired' : 'Submitted'}
                        </Badge>
                      )}
                      {isReleased && (
                        <Badge tone={att.passed ? 'green' : 'red'}>
                          {att.passed ? 'Passed' : 'Not Passed'} · {att.score}/{att.totalMarks}
                        </Badge>
                      )}
                    </div>
                    <h3 className="mt-2.5 text-base font-semibold text-foreground">{a.title}</h3>
                    {a.description && <p className="mt-1 text-sm text-muted-foreground">{a.description}</p>}
                    <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {a.durationMinutes} min
                      </span>
                      <span>{a.questionCount} questions</span>
                      <span>Pass: {a.passingMarks} marks</span>
                    </p>
                  </div>

                  <div className="mt-4 border-t border-border pt-3">
                    {!att ? (
                      <button
                        onClick={() => handleStart(a.id)}
                        disabled={startingId === a.id}
                        className="btn-primary text-xs"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {startingId === a.id ? 'Starting...' : 'Start Assessment'}
                      </button>
                    ) : att.status === 'IN_PROGRESS' ? (
                      <Link href={`/student/assessments/${att.id}`} className="btn-primary text-xs">
                        <Play className="h-3.5 w-3.5" />
                        Resume Attempt
                      </Link>
                    ) : (
                      <Link href={`/student/assessments/${att.id}`} className="btn-secondary text-xs">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isReleased ? 'View Results' : 'View Submission'}
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-foreground">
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
                  <BookOpen className="h-4 w-4 text-primary" />
                  <h3 className="text-base font-semibold text-foreground">{topic.title}</h3>
                </div>
                {topic.description && <p className="mt-1 text-sm text-muted-foreground">{topic.description}</p>}

                {topic.materials.length === 0 ? (
                  <p className="mt-3 text-xs text-muted-foreground">No materials added to this topic yet.</p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {topic.materials.map((m) => (
                      <li key={m.id} className="rounded-lg border border-border bg-surface-table/70 p-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {m.type === 'LINK' ? (
                            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-primary" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <span className="text-sm font-medium text-foreground">{m.title}</span>
                          <Badge tone={m.type === 'LINK' ? 'blue' : 'slate'}>{m.type}</Badge>
                        </div>
                        {m.type === 'TEXT' && m.content && (
                          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                            {m.content}
                          </p>
                        )}
                        {m.type === 'LINK' && m.url && (
                          <a
                            href={m.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1.5 inline-block break-all text-xs font-medium text-primary hover:underline"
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
