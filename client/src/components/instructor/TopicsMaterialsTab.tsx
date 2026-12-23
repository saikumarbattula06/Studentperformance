'use client';

import { BookOpen, ExternalLink, FileText, Plus, Trash2 } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { MaterialType } from '@/lib/types';

export interface MaterialItem {
  id: string;
  topicId: string;
  title: string;
  type: MaterialType;
  content: string | null;
  url: string | null;
}

export interface TopicItem {
  id: string;
  title: string;
  description: string;
  orderIndex: number;
  materials: MaterialItem[];
  _count: { questions: number };
}

export function TopicsMaterialsTab({
  courseId,
  topics,
  onChanged,
}: {
  courseId: string;
  topics: TopicItem[];
  onChanged: () => Promise<void>;
}) {
  const [topicForm, setTopicForm] = useState({ title: '', description: '' });
  const [addingTopic, setAddingTopic] = useState(false);

  const [materialTopicId, setMaterialTopicId] = useState<string | null>(null);
  const [matForm, setMatForm] = useState({
    title: '',
    type: 'TEXT' as MaterialType,
    content: '',
    url: '',
  });
  const [savingMat, setSavingMat] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const handleAddTopic = async (e: FormEvent) => {
    e.preventDefault();
    setAddingTopic(true);
    setMessage(null);
    try {
      await apiFetch(`/api/instructor/courses/${courseId}/topics`, {
        method: 'POST',
        body: {
          title: topicForm.title.trim(),
          description: topicForm.description.trim(),
          orderIndex: topics.length,
        },
      });
      setTopicForm({ title: '', description: '' });
      setMessage({ tone: 'success', text: 'Topic created.' });
      await onChanged();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to create topic' });
    } finally {
      setAddingTopic(false);
    }
  };

  const handleDeleteTopic = async (topicId: string, title: string) => {
    if (!confirm(`Delete topic "${title}" and its materials/questions?`)) return;
    setMessage(null);
    try {
      await apiFetch(`/api/instructor/topics/${topicId}`, { method: 'DELETE' });
      setMessage({ tone: 'success', text: `Deleted topic "${title}".` });
      await onChanged();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to delete topic' });
    }
  };

  const handleAddMaterial = async (e: FormEvent) => {
    e.preventDefault();
    if (!materialTopicId) return;
    setSavingMat(true);
    setMessage(null);
    try {
      await apiFetch(`/api/instructor/topics/${materialTopicId}/materials`, {
        method: 'POST',
        body: {
          title: matForm.title.trim(),
          type: matForm.type,
          content: matForm.type === 'TEXT' ? matForm.content.trim() : null,
          url: matForm.type === 'LINK' ? matForm.url.trim() : null,
        },
      });
      setMatForm({ title: '', type: 'TEXT', content: '', url: '' });
      setMaterialTopicId(null);
      setMessage({ tone: 'success', text: 'Material added.' });
      await onChanged();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to add material' });
    } finally {
      setSavingMat(false);
    }
  };

  const handleDeleteMaterial = async (materialId: string) => {
    setMessage(null);
    try {
      await apiFetch(`/api/instructor/materials/${materialId}`, { method: 'DELETE' });
      setMessage({ tone: 'success', text: 'Material deleted.' });
      await onChanged();
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to delete material' });
    }
  };

  return (
    <div className="space-y-6">
      {message && (
        <NoticeBanner tone={message.tone} message={message.text} onClose={() => setMessage(null)} />
      )}

      <form onSubmit={handleAddTopic} className="card space-y-3 p-5">
        <h3 className="text-sm font-semibold text-slate-900">Add a New Topic</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            required
            value={topicForm.title}
            onChange={(e) => setTopicForm({ ...topicForm, title: e.target.value })}
            placeholder="Topic title (e.g. Binary Search Trees)"
            className="input"
          />
          <input
            value={topicForm.description}
            onChange={(e) => setTopicForm({ ...topicForm, description: e.target.value })}
            placeholder="Short description (optional)"
            className="input"
          />
        </div>
        <button type="submit" disabled={addingTopic} className="btn-primary">
          <Plus className="h-4 w-4" />
          {addingTopic ? 'Adding...' : 'Add Topic'}
        </button>
      </form>

      {topics.length === 0 ? (
        <EmptyState
          title="No topics yet"
          description="Create topics first so you can attach study materials and generate MCQs."
        />
      ) : (
        <div className="space-y-4">
          {topics.map((topic) => (
            <div key={topic.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-brand-600" />
                    <h3 className="text-base font-semibold text-slate-900">{topic.title}</h3>
                    <Badge tone="slate">{topic._count.questions} questions</Badge>
                  </div>
                  {topic.description && (
                    <p className="mt-1 text-sm text-slate-600">{topic.description}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setMaterialTopicId(materialTopicId === topic.id ? null : topic.id);
                      setMatForm({ title: '', type: 'TEXT', content: '', url: '' });
                    }}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Material
                  </button>
                  <button
                    onClick={() => handleDeleteTopic(topic.id, topic.title)}
                    className="btn-danger px-2.5 py-1.5 text-xs"
                    aria-label="Delete topic"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {materialTopicId === topic.id && (
                <form
                  onSubmit={handleAddMaterial}
                  className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
                >
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      required
                      value={matForm.title}
                      onChange={(e) => setMatForm({ ...matForm, title: e.target.value })}
                      placeholder="Material title"
                      className="input sm:col-span-2"
                    />
                    <select
                      value={matForm.type}
                      onChange={(e) =>
                        setMatForm({ ...matForm, type: e.target.value as MaterialType })
                      }
                      className="input"
                    >
                      <option value="TEXT">Text Notes</option>
                      <option value="LINK">External Link</option>
                    </select>
                  </div>

                  {matForm.type === 'TEXT' ? (
                    <textarea
                      required
                      rows={4}
                      value={matForm.content}
                      onChange={(e) => setMatForm({ ...matForm, content: e.target.value })}
                      placeholder="Paste lecture notes or summary text (can be used for AI MCQ generation)..."
                      className="input"
                    />
                  ) : (
                    <input
                      required
                      type="url"
                      value={matForm.url}
                      onChange={(e) => setMatForm({ ...matForm, url: e.target.value })}
                      placeholder="https://example.com/resource"
                      className="input"
                    />
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setMaterialTopicId(null)}
                      className="btn-secondary text-xs"
                    >
                      Cancel
                    </button>
                    <button type="submit" disabled={savingMat} className="btn-primary text-xs">
                      {savingMat ? 'Saving...' : 'Save Material'}
                    </button>
                  </div>
                </form>
              )}

              {topic.materials.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">No study materials added to this topic yet.</p>
              ) : (
                <ul className="mt-4 space-y-2">
                  {topic.materials.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {m.type === 'LINK' ? (
                            <ExternalLink className="h-3.5 w-3.5 text-brand-600" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 text-slate-500" />
                          )}
                          <span className="text-sm font-medium text-slate-900">{m.title}</span>
                          <Badge tone={m.type === 'LINK' ? 'blue' : 'slate'}>{m.type}</Badge>
                        </div>
                        {m.type === 'TEXT' && m.content && (
                          <p className="mt-1 line-clamp-2 text-xs text-slate-600">{m.content}</p>
                        )}
                        {m.type === 'LINK' && m.url && (
                          <a
                            href={m.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-block truncate text-xs text-brand-600 hover:underline"
                          >
                            {m.url}
                          </a>
                        )}
                      </div>
                      <button
                        onClick={() => handleDeleteMaterial(m.id)}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label="Delete material"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
