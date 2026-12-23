'use client';

import { useAuth } from '@/components/AuthProvider';

export default function AdminDashboardPage() {
  const { user } = useAuth();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admin Dashboard</h1>
        <p className="text-sm text-slate-600">Welcome back, {user?.name}. Role: {user?.role}.</p>
      </div>
      <div className="card p-6 text-sm text-slate-600">
        Foundation is active. User management, course setup, and analytics will appear here.
      </div>
    </div>
  );
}
