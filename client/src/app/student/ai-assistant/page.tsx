'use client';

import { Bot, FileText, Loader2, Send } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface CourseOpt {
  id: string;
  code: string;
  title: string;
}

interface SourceRef {
  documentId: string;
  documentName: string;
  pageNumber: number | null;
  score: number;
}

interface ChatMsg {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  sources?: SourceRef[] | null;
  createdAt: string;
}

export default function AiAssistantPage() {
  const [courses, setCourses] = useState<CourseOpt[]>([]);
  const [courseId, setCourseId] = useState('');
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ courses: CourseOpt[] }>('/api/student/courses');
      setCourses(res.courses);
      if (res.courses.length > 0) setCourseId(res.courses[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load enrolled courses');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  const handleAsk = async (e: FormEvent) => {
    e.preventDefault();
    if (!courseId || !input.trim() || sending) return;
    const text = input.trim();
    setInput('');
    setError(null);
    setSending(true);

    const tempUserMsg: ChatMsg = {
      id: `tmp-${Date.now()}`,
      role: 'USER',
      content: text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      const res = await apiFetch<{
        conversationId: string;
        message: ChatMsg;
        sources: SourceRef[];
      }>('/api/ai-assistant/ask', {
        method: 'POST',
        body: { courseId, conversationId, message: text },
      });
      setConversationId(res.conversationId);
      setMessages((prev) => [...prev, { ...res.message, sources: res.sources }]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Assistant request failed');
    } finally {
      setSending(false);
    }
  };

  if (loading) return <LoadingState label="Loading AI Learning Assistant..." />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Bot className="h-6 w-6 text-indigo-600" />
            AI Learning Assistant (RAG)
          </h1>
          <p className="text-sm text-slate-600">
            Grounded strictly in uploaded documents from your enrolled courses with source citations.
          </p>
        </div>
        <select
          value={courseId}
          onChange={(e) => {
            setCourseId(e.target.value);
            setConversationId(undefined);
            setMessages([]);
          }}
          className="input sm:w-64"
        >
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} — {c.title}
            </option>
          ))}
        </select>
      </div>

      {error && <ErrorState message={error} />}

      {courses.length === 0 ? (
        <EmptyState title="No enrolled courses" description="Enroll in a course to chat with your AI tutor." />
      ) : (
        <div className="card flex h-[540px] flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {messages.length === 0 && (
              <div className="py-16 text-center text-sm text-slate-500">
                <Bot className="mx-auto mb-3 h-8 w-8 text-indigo-400" />
                <p className="font-medium text-slate-700">Ask anything about your selected course</p>
                <p className="mt-1 text-xs">
                  e.g. &ldquo;Explain binary search complexity&rdquo; or &ldquo;Summarize the uploaded lecture notes&rdquo;
                </p>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'USER' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'USER'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-900'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  {m.role === 'ASSISTANT' && m.sources && m.sources.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-200 pt-2">
                      {m.sources.map((s, idx) => (
                        <Badge key={idx} tone="blue">
                          <FileText className="mr-1 h-3 w-3" />
                          {s.documentName} · p.{s.pageNumber ?? 1}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAsk} className="flex gap-2 border-t border-slate-200 bg-white p-3">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question about this course..."
              className="input flex-1"
            />
            <button type="submit" disabled={sending || !input.trim()} className="btn-primary">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
