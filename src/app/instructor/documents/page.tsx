'use client';

import { CloudUpload, Download, FileText, Loader2, Sparkles, Trash2, Upload } from 'lucide-react';
import { DragEvent, FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { useToast } from '@/components/ui/ToastProvider';
import { apiFetch, ApiError, downloadCsv } from '@/lib/api';

interface CourseCtx {
  id: string;
  code: string;
  title: string;
  topics: Array<{ id: string; title: string }>;
}

interface DocItem {
  id: string;
  originalName: string;
  fileExt: string;
  sizeBytes: number;
  status: string;
  pageCount: number | null;
  summary: string | null;
  identifiedTopics: string[] | null;
  keyConcepts: string[] | null;
  createdAt: string;
  course: { id: string; code: string; title: string };
  topic: { id: string; title: string } | null;
  _count: { chunks: number; questions: number };
}

export default function InstructorDocumentsPage() {
  const toast = useToast();
  const [courses, setCourses] = useState<CourseCtx[]>([]);
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [courseId, setCourseId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [generatingId, setGeneratingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, dRes] = await Promise.all([
        apiFetch<{ courses: CourseCtx[] }>('/api/question-bank/courses'),
        apiFetch<{ documents: DocItem[] }>('/api/documents'),
      ]);
      setCourses(cRes.courses);
      setDocs(dRes.documents);
      if (cRes.courses.length > 0 && !courseId) {
        setCourseId(cRes.courses[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    load();
  }, [load]);

  const selectedCourse = courses.find((c) => c.id === courseId);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || !courseId) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('courseId', courseId);
      if (topicId) fd.append('topicId', topicId);
      const res = await fetch('/api/documents/upload', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Upload failed');
      setFile(null);
      const msg = `Uploaded & processed "${json.document.originalName}" (${json.document.chunkCount} RAG chunks indexed).`;
      setNotice(msg);
      toast.success('Document indexed', `${json.document.chunkCount} RAG chunks created.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleGenerate = async (doc: DocItem) => {
    const cObj = courses.find((c) => c.id === doc.course.id);
    const targetTopic = doc.topic?.id || cObj?.topics[0]?.id;
    if (!targetTopic) {
      setError('Add a topic to this course before generating questions.');
      return;
    }
    setGeneratingId(doc.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/documents/${doc.id}/generate-questions`, {
        method: 'POST',
        body: { topicId: targetTopic, difficulty: 'MEDIUM', count: 3 },
      });
      setNotice(res.message);
      toast.success('Draft MCQs generated', 'Review and approve them inside Question Bank.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'AI question generation failed');
    } finally {
      setGeneratingId(null);
    }
  };

  const handleDelete = async (doc: DocItem) => {
    if (!confirm(`Delete "${doc.originalName}" and its RAG chunks?`)) return;
    await apiFetch(`/api/documents/${doc.id}`, { method: 'DELETE' });
    toast.success('Document deleted');
    setNotice(`Deleted "${doc.originalName}".`);
    await load();
  };

  if (loading) return <LoadingState label="Loading document intelligence..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <FileText className="h-6 w-6 text-brand-600 dark:text-brand-400" />
          Document Intelligence
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload PDF, DOCX, PPTX, or TXT files with magic-byte verification, auto-summarization, RAG chunking, and AI MCQ generation.
        </p>
      </div>

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={load} />}

      <form onSubmit={handleUpload} className="card space-y-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Course</label>
            <select
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value);
                setTopicId('');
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
          <div>
            <label className="label">Topic (Optional)</label>
            <select value={topicId} onChange={(e) => setTopicId(e.target.value)} className="input">
              <option value="">Course-wide</option>
              {(selectedCourse?.topics ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          onDragEnter={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
            dragActive
              ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/40'
              : 'border-border bg-surface-table/70 dark:border-[#294A50] dark:bg-[#10282E]/50'
          }`}
        >
          <CloudUpload className="h-8 w-8 text-brand-500" />
          <p className="mt-2 text-sm font-semibold text-foreground">
            {file ? file.name : 'Drag and drop a file here, or choose from your device'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {file
              ? `${(file.size / 1024).toFixed(1)} KB selected`
              : 'Supports PDF, DOCX, PPTX, TXT · Max 15 MB · Magic-byte verified'}
          </p>
          <label className="btn-secondary mt-4 cursor-pointer text-xs">
            Select File
            <input
              type="file"
              accept=".pdf,.docx,.pptx,.txt"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="sr-only"
            />
          </label>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={uploading || !file} className="btn-primary">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {uploading ? 'Processing & Indexing...' : 'Upload & Analyze Document'}
          </button>
        </div>
      </form>

      {docs.length === 0 ? (
        <EmptyState
          title="No documents uploaded yet"
          description="Upload lecture slides or PDFs to power RAG chat and AI question generation."
        />
      ) : (
        <div className="space-y-4">
          {docs.map((d) => (
            <div key={d.id} className="card space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="blue">{d.course.code}</Badge>
                    <Badge tone={d.status === 'READY' ? 'green' : d.status === 'FAILED' ? 'red' : 'amber'}>
                      {d.status}
                    </Badge>
                    <Badge tone="slate">{d.fileExt.toUpperCase()}</Badge>
                    <Badge tone="purple">{d._count.chunks} chunks</Badge>
                  </div>
                  <h3 className="mt-2 font-semibold text-foreground">
                    {d.originalName}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {(d.sizeBytes / 1024).toFixed(1)} KB · {d.pageCount ?? 1} page(s)/slide(s) ·{' '}
                    {new Date(d.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => handleGenerate(d)}
                    disabled={generatingId === d.id || d.status !== 'READY'}
                    className="btn-primary px-3 py-1.5 text-xs"
                  >
                    {generatingId === d.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Generate MCQs
                  </button>
                  <button
                    onClick={() => downloadCsv(`/api/documents/${d.id}/download`, d.originalName)}
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                    aria-label={`Download ${d.originalName}`}
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(d)}
                    className="btn-danger px-2.5 py-1.5 text-xs"
                    aria-label={`Delete ${d.originalName}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {d.summary && (
                <p className="rounded-xl bg-surface-table p-3 text-xs leading-relaxed text-muted-foreground dark:bg-[#10282E]/60 dark:text-[#EAF5F5]">
                  <span className="font-semibold text-foreground">Summary:</span>{' '}
                  {d.summary}
                </p>
              )}
              {d.keyConcepts && d.keyConcepts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {d.keyConcepts.map((kc) => (
                    <Badge key={kc} tone="slate">
                      {kc}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
