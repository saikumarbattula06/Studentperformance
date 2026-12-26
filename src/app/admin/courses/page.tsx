'use client';

import { Pencil, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface SimpleUser {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
}

interface AdminCourse {
  id: string;
  code: string;
  title: string;
  description: string;
  instructorId: string | null;
  instructor: SimpleUser | null;
  isActive: boolean;
  _count: { enrollments: number; topics: number; assessments: number };
}

interface EnrollmentRow {
  id: string;
  studentId: string;
  enrolledAt: string;
  student: SimpleUser;
}

export default function AdminCoursesPage() {
  const [courses, setCourses] = useState<AdminCourse[]>([]);
  const [instructors, setInstructors] = useState<SimpleUser[]>([]);
  const [students, setStudents] = useState<SimpleUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [instructorFilter, setInstructorFilter] = useState('');

  // Course modal
  const [courseModal, setCourseModal] = useState(false);
  const [editing, setEditing] = useState<AdminCourse | null>(null);
  const [form, setForm] = useState({ code: '', title: '', description: '', instructorId: '' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteCourse, setDeleteCourse] = useState<AdminCourse | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Enrollment modal
  const [enrollCourse, setEnrollCourse] = useState<AdminCourse | null>(null);
  const [enrollments, setEnrollments] = useState<EnrollmentRow[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [enrollLoading, setEnrollLoading] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [removingStudentId, setRemovingStudentId] = useState<string | null>(null);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  const loadLookups = useCallback(async () => {
    try {
      const [instRes, studRes] = await Promise.all([
        apiFetch<{ users: SimpleUser[] }>('/api/admin/users?role=INSTRUCTOR&status=active'),
        apiFetch<{ users: SimpleUser[] }>('/api/admin/users?role=STUDENT&status=active'),
      ]);
      setInstructors(instRes.users);
      setStudents(studRes.users);
    } catch {
      // non-fatal, main fetch surfaces errors
    }
  }, []);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter) params.set('status', statusFilter);
      if (instructorFilter) params.set('instructorId', instructorFilter);
      const data = await apiFetch<{ courses: AdminCourse[] }>(`/api/admin/courses?${params.toString()}`);
      setCourses(data.courses);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load courses');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, instructorFilter]);

  useEffect(() => {
    loadLookups();
  }, [loadLookups]);

  useEffect(() => {
    const timer = setTimeout(loadCourses, 200);
    return () => clearTimeout(timer);
  }, [loadCourses]);

  const openCreate = () => {
    loadLookups();
    setEditing(null);
    setForm({ code: '', title: '', description: '', instructorId: '' });
    setFormError(null);
    setCourseModal(true);
  };

  const openEdit = (c: AdminCourse) => {
    loadLookups();
    setEditing(c);
    setForm({
      code: c.code,
      title: c.title,
      description: c.description,
      instructorId: c.instructorId || '',
    });
    setFormError(null);
    setCourseModal(true);
  };

  const handleSaveCourse = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        title: form.title.trim(),
        description: form.description.trim(),
        instructorId: form.instructorId || null,
      };
      if (editing) {
        await apiFetch(`/api/admin/courses/${editing.id}`, { method: 'PATCH', body: payload });
        setNotice(`Updated course ${payload.code}.`);
      } else {
        await apiFetch('/api/admin/courses', { method: 'POST', body: payload });
        setNotice(`Created course ${payload.code}.`);
      }
      setCourseModal(false);
      await loadCourses();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save course');
    } finally {
      setSaving(false);
    }
  };

  const toggleCourseStatus = async (c: AdminCourse) => {
    try {
      await apiFetch(`/api/admin/courses/${c.id}`, {
        method: 'PATCH',
        body: { isActive: !c.isActive },
      });
      setNotice(`${c.code} is now ${c.isActive ? 'inactive' : 'active'}.`);
      await loadCourses();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update course status');
    }
  };

  const handleDeleteCourse = async () => {
    if (!deleteCourse || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiFetch(`/api/admin/courses/${deleteCourse.id}`, { method: 'DELETE' });
      const deletedCode = deleteCourse.code;
      setDeleteCourse(null);
      setNotice(`Permanently deleted course ${deletedCode} and its associated records.`);
      await loadCourses();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Could not delete course');
    } finally {
      setDeleting(false);
    }
  };

  const fetchEnrollments = async (courseId: string) => {
    const data = await apiFetch<{ enrollments: EnrollmentRow[] }>(`/api/admin/courses/${courseId}/enrollments`);
    setEnrollments(data.enrollments);
  };

  const openEnrollments = async (c: AdminCourse) => {
    loadLookups();
    setEnrollCourse(c);
    setEnrollError(null);
    setSelectedStudentId('');
    setEnrollLoading(true);
    try {
      await fetchEnrollments(c.id);
    } catch (err) {
      setEnrollError(err instanceof ApiError ? err.message : 'Could not load enrollments');
    } finally {
      setEnrollLoading(false);
    }
  };

  const handleEnroll = async (e: FormEvent) => {
    e.preventDefault();
    if (!enrollCourse || !selectedStudentId || enrolling) return;
    setEnrolling(true);
    setEnrollError(null);
    try {
      await apiFetch(`/api/admin/courses/${enrollCourse.id}/enrollments`, {
        method: 'POST',
        body: { studentId: selectedStudentId },
      });
      setSelectedStudentId('');
      await Promise.all([fetchEnrollments(enrollCourse.id), loadCourses()]);
      setNotice(`Enrolled student in ${enrollCourse.code}.`);
    } catch (err) {
      setEnrollError(err instanceof ApiError ? err.message : 'Could not enroll student');
    } finally {
      setEnrolling(false);
    }
  };

  const handleUnenroll = async (studentId: string) => {
    if (!enrollCourse || removingStudentId) return;
    setRemovingStudentId(studentId);
    setEnrollError(null);
    try {
      await apiFetch(`/api/admin/courses/${enrollCourse.id}/enrollments/${studentId}`, { method: 'DELETE' });
      await Promise.all([fetchEnrollments(enrollCourse.id), loadCourses()]);
      setNotice(`Removed student from ${enrollCourse.code}.`);
    } catch (err) {
      setEnrollError(err instanceof ApiError ? err.message : 'Could not remove enrollment');
    } finally {
      setRemovingStudentId(null);
    }
  };

  const enrolledIds = new Set(enrollments.map((e) => e.studentId));
  const availableStudents = students.filter((s) => !enrolledIds.has(s.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Course Management</h1>
          <p className="text-sm text-muted-foreground">Create courses, assign instructors, and manage student enrollments.</p>
        </div>
        <button onClick={openCreate} className="btn-primary">
          <Plus className="h-4 w-4" />
          Add Course
        </button>
      </div>

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadCourses} />}

      <div className="card p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code or title..."
              className="input pl-9"
            />
          </div>
          <select value={instructorFilter} onChange={(e) => setInstructorFilter(e.target.value)} className="input">
            <option value="">All instructors</option>
            <option value="unassigned">Unassigned</option>
            {instructors.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name}
              </option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input">
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading courses..." />
      ) : error && courses.length === 0 ? null : courses.length === 0 ? (
        <EmptyState title="No courses found" description="Create your first course or adjust your search filters." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {courses.map((c) => (
            <div key={c.id} className="card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Badge tone="blue">{c.code}</Badge>
                    <h2 className="mt-2 text-lg font-semibold text-foreground">{c.title}</h2>
                  </div>
                  <Badge tone={c.isActive ? 'green' : 'red'}>{c.isActive ? 'Active' : 'Inactive'}</Badge>
                </div>
                {c.description && <p className="mt-1.5 text-sm text-muted-foreground">{c.description}</p>}
                <div className="mt-4 space-y-1 text-xs text-muted-foreground">
                  <p>
                    <span className="font-semibold text-foreground">Instructor:</span>{' '}
                    {c.instructor ? `${c.instructor.name} (${c.instructor.email})` : 'Unassigned'}
                  </p>
                  <p>
                    {c._count.enrollments} students · {c._count.topics} topics · {c._count.assessments} assessments
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
                <button onClick={() => openEnrollments(c)} className="btn-primary px-3 py-1.5 text-xs">
                  <Users className="h-3.5 w-3.5" />
                  Enrollments
                </button>
                <button onClick={() => openEdit(c)} className="btn-secondary px-3 py-1.5 text-xs">
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  onClick={() => toggleCourseStatus(c)}
                  className={c.isActive ? 'btn-secondary px-3 py-1.5 text-xs text-amber-700' : 'btn-secondary px-3 py-1.5 text-xs text-emerald-800 dark:text-emerald-300'}
                >
                  {c.isActive ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  onClick={() => {
                    setDeleteCourse(c);
                    setDeleteError(null);
                  }}
                  className="btn-danger ml-auto px-3 py-1.5 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {courseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="card w-full max-w-md p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">{editing ? 'Edit Course' : 'Create Course'}</h2>
              <button onClick={() => setCourseModal(false)} className="rounded p-1 text-muted-foreground hover:bg-surface-subtle">
                <X className="h-4 w-4" />
              </button>
            </div>
            {formError && (
              <div className="mb-4">
                <NoticeBanner tone="error" message={formError} />
              </div>
            )}
            <form onSubmit={handleSaveCourse} className="space-y-4">
              <div>
                <label className="label">Course Code</label>
                <input
                  required
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="CS101"
                  className="input uppercase"
                />
              </div>
              <div>
                <label className="label">Title</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Data Structures & Algorithms"
                  className="input"
                />
              </div>
              <div>
                <label className="label">Description</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="input"
                />
              </div>
              <div>
                <label className="label">Assigned Instructor</label>
                <select
                  value={form.instructorId}
                  onChange={(e) => setForm({ ...form, instructorId: e.target.value })}
                  className="input"
                >
                  <option value="">Unassigned</option>
                  {editing?.instructor &&
                    !instructors.some((inst) => inst.id === editing.instructor!.id) && (
                      <option value={editing.instructor.id}>
                        {editing.instructor.name} ({editing.instructor.email}) — Inactive
                      </option>
                    )}
                  {instructors.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.name} ({inst.email})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCourseModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Course'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {enrollCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="card flex max-h-[85vh] w-full max-w-lg flex-col p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-foreground">Manage Enrollments</h2>
                <p className="text-xs text-muted-foreground">
                  {enrollCourse.code} — {enrollCourse.title}
                </p>
              </div>
              <button onClick={() => setEnrollCourse(null)} className="rounded p-1 text-muted-foreground hover:bg-surface-subtle">
                <X className="h-4 w-4" />
              </button>
            </div>

            {enrollError && (
              <div className="mb-3">
                <NoticeBanner tone="error" message={enrollError} />
              </div>
            )}

            <form onSubmit={handleEnroll} className="mb-4 flex gap-2">
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="input flex-1"
              >
                <option value="">Select a student to enroll...</option>
                {availableStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.email})
                  </option>
                ))}
              </select>
              <button type="submit" disabled={!selectedStudentId || enrolling} className="btn-primary shrink-0">
                {enrolling ? 'Enrolling...' : 'Enroll'}
              </button>
            </form>

            <div className="flex-1 overflow-y-auto">
              {enrollLoading ? (
                <LoadingState label="Loading enrollments..." />
              ) : enrollments.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No students enrolled yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {enrollments.map((en) => (
                    <li key={en.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="text-sm font-medium text-foreground">{en.student.name}</p>
                        <p className="text-xs text-muted-foreground">{en.student.email}</p>
                      </div>
                      <button
                        onClick={() => handleUnenroll(en.studentId)}
                        disabled={removingStudentId === en.studentId}
                        className="btn-danger px-2.5 py-1 text-xs disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {removingStudentId === en.studentId ? 'Removing...' : 'Remove'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {deleteCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="card w-full max-w-md space-y-4 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-foreground">Delete Course</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {deleteCourse.code} — {deleteCourse.title}
                </p>
              </div>
              <button
                onClick={() => setDeleteCourse(null)}
                disabled={deleting}
                className="rounded p-1 text-muted-foreground hover:bg-surface-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {deleteError && <NoticeBanner tone="error" message={deleteError} />}

            <div className="rounded-lg border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs leading-relaxed text-red-700 dark:text-red-300">
              <p className="font-semibold">This action cannot be undone.</p>
              <p className="mt-1">
                Deleting <strong>{deleteCourse.code}</strong> will permanently remove:
              </p>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
                <li>{deleteCourse._count.enrollments} student enrollment(s)</li>
                <li>{deleteCourse._count.topics} topic(s), materials, and question bank items</li>
                <li>{deleteCourse._count.assessments} assessment(s), including published/released results and attempts</li>
                <li>Associated documents, RAG chunks, practice sessions, and certificates</li>
              </ul>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteCourse(null)}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteCourse}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleting ? 'Deleting...' : 'Permanently Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
