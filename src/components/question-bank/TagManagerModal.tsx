'use client';

import { Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { Badge } from '@/components/Badge';
import { NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import { TagBadge } from './TagBadge';
import type { QbCourseContext, QbTag, TagColor } from './types';

const COLORS: TagColor[] = ['indigo', 'blue', 'emerald', 'amber', 'purple', 'rose', 'slate'];

export function TagManagerModal({
  courses,
  defaultCourseId,
  onClose,
  onChanged,
}: {
  courses: QbCourseContext[];
  defaultCourseId?: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [courseId, setCourseId] = useState(defaultCourseId || courses[0]?.id || '');
  const [name, setName] = useState('');
  const [color, setColor] = useState<TagColor>('indigo');
  const [editing, setEditing] = useState<QbTag | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const selectedCourse = courses.find((c) => c.id === courseId);
  const tags = selectedCourse?.questionTags ?? [];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!courseId || !name.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      if (editing) {
        await apiFetch(`/api/question-bank/tags/${editing.id}`, {
          method: 'PATCH',
          body: { name: name.trim(), color },
        });
        setNotice({ tone: 'success', text: `Updated tag "${name.trim()}".` });
      } else {
        await apiFetch('/api/question-bank/tags', {
          method: 'POST',
          body: { courseId, name: name.trim(), color },
        });
        setNotice({ tone: 'success', text: `Created tag "${name.trim()}".` });
      }
      setName('');
      setEditing(null);
      await onChanged();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to save tag' });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (tag: QbTag) => {
    if (!confirm(`Delete unused tag "${tag.name}"?`)) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiFetch(`/api/question-bank/tags/${tag.id}`, { method: 'DELETE' });
      setNotice({ tone: 'success', text: `Deleted tag "${tag.name}".` });
      await onChanged();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not delete tag' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="card flex max-h-[88vh] w-full max-w-xl flex-col p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold text-foreground">Manage Question Tags</h2>
          </div>
          <button onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-surface-subtle" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {notice && (
          <div className="mb-3">
            <NoticeBanner tone={notice.tone} message={notice.text} onClose={() => setNotice(null)} />
          </div>
        )}

        <div className="mb-4">
          <label className="label">Course Scope</label>
          <select
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value);
              setEditing(null);
              setName('');
            }}
            className="input"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleSubmit} className="mb-5 space-y-3 rounded-lg border border-border bg-surface-table p-4">
          <p className="text-xs font-semibold text-muted-foreground">{editing ? `Edit Tag "${editing.name}"` : 'Create New Tag'}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Recursion, Midterm-Prep"
              className="input flex-1"
            />
            <select value={color} onChange={(e) => setColor(e.target.value as TagColor)} className="input sm:w-32">
              {COLORS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between gap-2">
            <TagBadge name={name.trim() || 'preview'} color={color} />
            <div className="flex gap-2">
              {editing && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setName('');
                  }}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Cancel Edit
                </button>
              )}
              <button type="submit" disabled={busy} className="btn-primary px-3 py-1.5 text-xs">
                <Plus className="h-3.5 w-3.5" />
                {editing ? 'Update Tag' : 'Add Tag'}
              </button>
            </div>
          </div>
        </form>

        <div className="flex-1 overflow-y-auto">
          {tags.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No tags defined for this course yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {tags.map((t) => {
                const count = t._count?.assignments ?? 0;
                return (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <TagBadge name={t.name} color={t.color} />
                      <Badge tone="slate">{count} question(s)</Badge>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(t);
                          setName(t.name);
                          setColor((COLORS.includes(t.color as TagColor) ? t.color : 'indigo') as TagColor);
                        }}
                        className="btn-secondary px-2 py-1 text-xs"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={busy || count > 0}
                        title={count > 0 ? 'Remove tag from all questions before deleting' : 'Delete unused tag'}
                        onClick={() => handleDelete(t)}
                        className="btn-danger px-2 py-1 text-xs"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
