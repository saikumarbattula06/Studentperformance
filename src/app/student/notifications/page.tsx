'use client';

import { Bell, CheckCheck, Megaphone } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface Notif {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  course: { code: string } | null;
  author: { name: string };
}

export default function StudentNotificationsPage() {
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nRes, aRes, pRes] = await Promise.all([
        apiFetch<{ notifications: Notif[] }>('/api/notifications'),
        apiFetch<{ announcements: AnnouncementItem[] }>('/api/notifications/announcements'),
        apiFetch<{ preferences: Record<string, boolean> }>('/api/notifications/preferences'),
      ]);
      setNotifs(nRes.notifications);
      setAnnouncements(aRes.announcements);
      setPrefs(pRes.preferences);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await load();
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setNotice('All notifications marked as read.');
    await load();
  };

  const togglePref = async (key: string) => {
    const next = !prefs[key];
    setPrefs((prev) => ({ ...prev, [key]: next }));
    await apiFetch('/api/notifications/preferences', {
      method: 'PATCH',
      body: { [key]: next },
    });
  };

  if (loading) return <LoadingState label="Loading notifications..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Bell className="h-6 w-6 text-primary" />
            Notifications & Announcements
          </h1>
          <p className="text-sm text-muted-foreground">Stay up to date with assessments, materials, results, and announcements.</p>
        </div>
        <button onClick={markAllRead} className="btn-secondary text-xs">
          <CheckCheck className="h-4 w-4" /> Mark All Read
        </button>
      </div>

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <h2 className="text-sm font-semibold text-foreground">Inbox ({notifs.length})</h2>
          {notifs.length === 0 ? (
            <EmptyState title="No notifications yet" />
          ) : (
            <div className="card divide-y divide-border">
              {notifs.map((n) => (
                <div key={n.id} className={`flex items-start justify-between gap-3 p-4 ${!n.isRead ? 'bg-surface-subtle/60' : ''}`}>
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge tone={n.isRead ? 'slate' : 'blue'}>{n.type.replace(/_/g, ' ')}</Badge>
                      <span className="text-xs text-muted-foreground">{new Date(n.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mt-1 font-semibold text-foreground">{n.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{n.message}</p>
                  </div>
                  {!n.isRead && (
                    <button onClick={() => markRead(n.id)} className="btn-secondary shrink-0 px-2.5 py-1 text-xs">
                      Mark Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <h2 className="pt-2 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Megaphone className="h-4 w-4 text-primary" /> Announcements
          </h2>
          {announcements.length === 0 ? (
            <EmptyState title="No announcements" />
          ) : (
            <div className="space-y-2.5">
              {announcements.map((a) => (
                <div key={a.id} className="card p-4">
                  <div className="flex items-center gap-2 text-xs">
                    <Badge tone={a.course ? 'blue' : 'purple'}>{a.course?.code || 'Platform'}</Badge>
                    <span className="text-muted-foreground">By {a.author.name}</span>
                  </div>
                  <p className="mt-1 font-semibold text-foreground">{a.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{a.content}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card h-fit space-y-3 p-5">
          <h2 className="text-sm font-semibold text-foreground">Preferences</h2>
          {[
            ['assessmentReminders', 'Assessment Reminders'],
            ['resultNotifications', 'Result Releases'],
            ['materialNotifications', 'New Materials'],
            ['studyPlanReminders', 'Study Plan Reminders'],
            ['announcements', 'Announcements'],
            ['emailEnabled', 'Email Notifications'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(prefs[key])}
                onChange={() => togglePref(key)}
                className="rounded border-border text-primary"
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
