'use client';

import { LogOut, Monitor, Moon, ShieldCheck, Sun, User as UserIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Badge } from '@/components/Badge';
import { useTheme, type ThemePreference } from '@/components/ThemeProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { apiFetch, ApiError } from '@/lib/api';
import { getRoleLoginPath } from '@/lib/types';

export function SettingsView() {
  const { user, logout } = useAuth();
  const { preference, setTheme } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const [revoking, setRevoking] = useState(false);

  if (!user) return null;

  const handleRevokeAll = async () => {
    setRevoking(true);
    try {
      await apiFetch('/api/auth/logout-all', { method: 'POST' });
      toast.success('All sessions invalidated', 'Please sign in again.');
      const loginPath = getRoleLoginPath(user.role);
      await logout();
      router.replace(loginPath);
    } catch (err) {
      toast.error(
        'Could not revoke sessions',
        err instanceof ApiError ? err.message : 'Please try again.'
      );
    } finally {
      setRevoking(false);
    }
  };

  const options: Array<{ id: ThemePreference; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'light', label: 'Light', Icon: Sun },
    { id: 'dark', label: 'Dark', Icon: Moon },
    { id: 'system', label: 'System', Icon: Monitor },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Account &amp; Preferences</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your Arctic Teal appearance preference and active JWT sessions.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-subtle text-primary">
              <UserIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">Profile</h2>
              <p className="text-xs text-muted-foreground">Verified identity from PostgreSQL</p>
            </div>
          </div>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between gap-4 border-b border-border pb-2.5">
              <dt className="text-muted-foreground">Name</dt>
              <dd className="font-semibold text-foreground">{user.name}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-border pb-2.5">
              <dt className="text-muted-foreground">Email</dt>
              <dd className="font-medium text-foreground">{user.email}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Role</dt>
              <dd>
                <Badge tone={user.role === 'ADMIN' ? 'purple' : user.role === 'INSTRUCTOR' ? 'blue' : 'green'}>
                  {user.role}
                </Badge>
              </dd>
            </div>
          </dl>
        </div>

        <div className="card p-6">
          <h2 className="text-base font-bold text-foreground">Appearance (Arctic Teal)</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Choose Light, Dark, or follow your operating system preference.
          </p>
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            {options.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTheme(id)}
                className={`flex flex-col items-center gap-2 rounded-lg border px-3 py-3.5 text-xs font-semibold transition ${
                  preference === id
                    ? 'border-primary bg-surface-subtle text-primary'
                    : 'border-border bg-card text-muted-foreground hover:bg-surface-hover hover:text-foreground'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <h2 className="text-base font-bold text-foreground">Session Security</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Signing out from all devices increments your server-side{' '}
              <code className="rounded bg-surface-subtle px-1.5 py-0.5 text-xs">tokenVersion</code>,
              immediately invalidating every issued JWT session.
            </p>
            <button
              type="button"
              onClick={handleRevokeAll}
              disabled={revoking}
              className="btn-danger mt-4"
            >
              <LogOut className="h-4 w-4" />
              {revoking ? 'Invalidating sessions...' : 'Sign out of all devices'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
