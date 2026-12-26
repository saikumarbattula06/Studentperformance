'use client';

import {
  Bot,
  Check,
  Copy,
  FileText,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { useToast } from '@/components/ui/ToastProvider';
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

interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
  course: { id: string; code: string; title: string };
  _count: { messages: number };
}

const SUGGESTED_PROMPTS = [
  'Summarize the key concepts from this course material.',
  'Give me a worked example of an important topic.',
  'Create 3 practice questions to test my understanding.',
  'Explain the hardest concept in simple terms.',
];

export default function AiAssistantPage() {
  const toast = useToast();
  const scrollRef = useRef<HTMLDivElement>(null);

  const [courses, setCourses] = useState<CourseOpt[]>([]);
  const [courseId, setCourseId] = useState('');
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingConv, setLoadingConv] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadConversations = useCallback(async (targetCourseId?: string) => {
    try {
      const qs = targetCourseId ? `?courseId=${encodeURIComponent(targetCourseId)}` : '';
      const res = await apiFetch<{ conversations: ConversationSummary[] }>(
        `/api/ai-assistant/conversations${qs}`
      );
      setConversations(res.conversations);
    } catch {
      // Non-blocking: sidebar remains optional if empty
    }
  }, []);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ courses: CourseOpt[] }>('/api/student/courses');
      setCourses(res.courses);
      if (res.courses.length > 0) {
        const firstId = res.courses[0].id;
        setCourseId(firstId);
        await loadConversations(firstId);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load enrolled courses');
    } finally {
      setLoading(false);
    }
  }, [loadConversations]);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending]);

  const openConversation = async (convId: string) => {
    setLoadingConv(true);
    setError(null);
    try {
      const res = await apiFetch<{
        conversation: { id: string; courseId: string; messages: ChatMsg[] };
      }>(`/api/ai-assistant/conversations/${convId}`);
      setConversationId(res.conversation.id);
      setCourseId(res.conversation.courseId);
      setMessages(res.conversation.messages);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load conversation');
    } finally {
      setLoadingConv(false);
    }
  };

  const startNewChat = () => {
    setConversationId(undefined);
    setMessages([]);
    setError(null);
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.info('Copied response to clipboard');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      toast.error('Copy failed');
    }
  };

  const sendPrompt = async (text: string) => {
    if (!courseId || !text.trim() || sending) return;
    setInput('');
    setError(null);
    setSending(true);

    const tempUserMsg: ChatMsg = {
      id: `tmp-${Date.now()}`,
      role: 'USER',
      content: text.trim(),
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
        body: { courseId, conversationId, message: text.trim() },
      });
      setConversationId(res.conversationId);
      setMessages((prev) => [...prev, { ...res.message, sources: res.sources }]);
      await loadConversations(courseId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Assistant request failed');
    } finally {
      setSending(false);
    }
  };

  const handleAsk = async (e: FormEvent) => {
    e.preventDefault();
    await sendPrompt(input);
  };

  if (loading) return <LoadingState label="Loading AI Learning Assistant..." />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Bot className="h-6 w-6 text-brand-600 dark:text-brand-400" />
            AI Learning Assistant
          </h1>
          <p className="text-sm text-muted-foreground">
            Grounded strictly in uploaded documents from your enrolled courses with source citations.
          </p>
        </div>
        <select
          value={courseId}
          onChange={(e) => {
            const next = e.target.value;
            setCourseId(next);
            setConversationId(undefined);
            setMessages([]);
            loadConversations(next);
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
        <EmptyState
          title="No enrolled courses"
          description="Enroll in a course to chat with your course-scoped AI tutor."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Conversation History Sidebar */}
          <aside className="card flex flex-col overflow-hidden lg:col-span-3 lg:h-[580px]">
            <div className="border-b border-border p-3 dark:border-[#294A50]">
              <button
                type="button"
                onClick={startNewChat}
                className="btn-primary w-full py-2 text-xs"
              >
                <MessageSquarePlus className="h-4 w-4" />
                New Conversation
              </button>
            </div>
            <div className="max-h-48 flex-1 space-y-1 overflow-y-auto p-2 lg:max-h-none">
              {conversations.length === 0 ? (
                <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                  No past chats for this course yet.
                </p>
              ) : (
                conversations.map((conv) => {
                  const active = conv.id === conversationId;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => openConversation(conv.id)}
                      className={`w-full rounded-xl px-3 py-2 text-left text-xs transition ${
                        active
                          ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300'
                          : 'text-muted-foreground hover:bg-surface-subtle dark:text-[#EAF5F5] dark:hover:bg-[#20464D]/70'
                      }`}
                    >
                      <p className="truncate font-semibold">{conv.title || 'Course Chat'}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {conv._count.messages} message(s)
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Chat Area */}
          <div className="card flex h-[580px] flex-col overflow-hidden lg:col-span-9">
            <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
              {loadingConv ? (
                <LoadingState label="Loading conversation..." />
              ) : messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-950/70 dark:text-brand-400">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <p className="font-display text-base font-bold text-foreground">
                    Ask anything about your selected course
                  </p>
                  <p className="mt-1 max-w-md text-xs text-muted-foreground">
                    Responses are retrieved strictly from enrolled course documents and never access other courses.
                  </p>
                  <div className="mt-6 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                    {SUGGESTED_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => sendPrompt(prompt)}
                        className="rounded-xl border border-border bg-surface-table px-3.5 py-2.5 text-left text-xs font-medium text-muted-foreground transition hover:border-brand-300 hover:bg-brand-50/70 dark:border-[#294A50] dark:bg-[#10282E]/60 dark:text-[#EAF5F5] dark:hover:border-brand-500/50 dark:hover:bg-brand-950/40"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'USER' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        m.role === 'USER'
                          ? 'bg-brand-600 text-white'
                          : 'border border-border bg-surface-table text-foreground dark:border-[#294A50] dark:bg-[#10282E]/70 dark:text-[#EAF5F5]'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{m.content}</p>
                      {m.role === 'ASSISTANT' && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 dark:border-[#294A50]">
                          <div className="flex flex-wrap gap-1.5">
                            {(m.sources ?? []).map((s, idx) => (
                              <Badge key={idx} tone="blue">
                                <FileText className="mr-1 h-3 w-3" />
                                {s.documentName} · p.{s.pageNumber ?? 1}
                              </Badge>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText(m.id, m.content)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-slate-200/70 hover:text-foreground dark:text-[#A8C3C7] dark:hover:bg-[#20464D] dark:hover:text-slate-200"
                          >
                            {copiedId === m.id ? (
                              <Check className="h-3 w-3 text-emerald-500" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedId === m.id ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
              {sending && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-2xl border border-border bg-surface-table px-4 py-3 text-xs text-muted-foreground dark:border-[#294A50] dark:bg-[#10282E]/70 dark:text-[#A8C3C7]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-500" />
                    Searching course documents and drafting reply...
                  </div>
                </div>
              )}
            </div>

            <form
              onSubmit={handleAsk}
              className="flex gap-2 border-t border-border bg-card p-3 dark:border-[#294A50] dark:bg-[#142F36]"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask a question about this course..."
                className="input flex-1"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="btn-primary px-5"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
