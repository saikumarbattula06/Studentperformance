'use client';

import { ScrollText } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  createdAt: string;
  actor: { name: string; email: string; role: string } | null;
}

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ logs: AuditRow[] }>('/api/institutions/audit-logs?limit=100');
      setLogs(res.logs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading audit logs..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <ScrollText className="h-6 w-6 text-primary" />
          Audit Logs
        </h1>
        <p className="text-sm text-muted-foreground">Immutable activity log for governance, uploads, and academic administration.</p>
      </div>

      {logs.length === 0 ? (
        <EmptyState title="No audit events yet" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-sm">
            <thead className="bg-surface-table text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3"><Badge tone="purple">{l.action}</Badge></td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{l.entityType}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{l.actor ? `${l.actor.name} (${l.actor.role})` : 'System'}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{l.ipAddress || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
