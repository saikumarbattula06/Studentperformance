'use client';

import { Megaphone, Pin, Plus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  isPinned: boolean;
  createdAt: string;
  author: { id: string; name: string; role: string };
  course: { id: string; code: string; title: string } | null;
}

interface CourseOption {
  id: string;
  code: string;
  title: string;
}

export function AnnouncementsView({ role }: { role: 'ADMIN' | 'INSTRUCTOR' }) {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [courseId, setCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const courseUrl = role === 'ADMIN' ? '/api/admin/courses' : '/api/instructor/courses';
      const [annRes, cRes] = await Promise.all([
        apiFetch<{ announcements: AnnouncementItem[] }>('/api/notifications/announcements'),
        apiFetch<{ courses: CourseOption[] }>(courseUrl),
      ]);
      setItems(annRes.announcements);
      setCourses(cRes.courses);
      if (role === 'INSTRUCTOR' && cRes.courses.length > 0 && !courseId) {
        setCourseId(cRes.courses[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load announcements');
    } finally {
      setLoading(false);
    }
  }, [role, courseId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/notifications/announcements', {
        method: 'POST',
        body: {
          courseId: courseId || null,
          title: title.trim(),
          content: content.trim(),
          isPinned,
        },
      });
      setTitle('');
      setContent('');
      setIsPinned(false);
      setNotice('Announcement published and notifications delivered.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not post announcement');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <Megaphone className="h-6 w-6 text-primary" />
          Announcements
        </h1>
        <p className="text-sm text-muted-foreground">
          Publish {role === 'ADMIN' ? 'platform-wide or course' : 'course'} announcements with instant in-app notifications.
        </p>
      </div>

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={load} />}

      <form onSubmit={handleCreate} className="card space-y-3 p-5">
        <h2 className="text-sm font-semibold text-foreground">Post Announcement</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Announcement title"
            className="input sm:col-span-2"
          />
          <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="input" required={role === 'INSTRUCTOR'}>
            {role === 'ADMIN' && <option value="">Platform-wide (All Users)</option>}
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
        </div>
        <textarea
          required
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Write your announcement message..."
          className="input"
        />
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} className="rounded border-border text-primary" />
            Pin to top
          </label>
          <button type="submit" disabled={saving} className="btn-primary text-xs">
            <Plus className="h-4 w-4" />
            {saving ? 'Posting...' : 'Publish Announcement'}
          </button>
        </div>
      </form>

      {loading ? (
        <LoadingState label="Loading announcements..." />
      ) : items.length === 0 ? (
        <EmptyState title="No announcements yet" />
      ) : (
        <div className="space-y-3">
          {items.map((a) => (
            <div key={a.id} className="card p-5">
              <div className="flex flex-wrap items-center gap-2">
                {a.isPinned && (
                  <Badge tone="amber">
                    <Pin className="mr-1 h-3 w-3" /> Pinned
                  </Badge>
                )}
                <Badge tone={a.course ? 'blue' : 'purple'}>
                  {a.course ? a.course.code : 'Platform'}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  By {a.author.name} · {new Date(a.createdAt).toLocaleString()}
                </span>
              </div>
              <h3 className="mt-2 font-semibold text-foreground">{a.title}</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{a.content}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
