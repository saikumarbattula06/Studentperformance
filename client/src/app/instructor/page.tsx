'use client';

import { useAuth } from '@/components/AuthProvider';

export default function InstructorDashboardPage() {
  const { user } = useAuth();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Instructor Dashboard</h1>
        <p className="text-sm text-slate-600">Welcome back, {user?.name}. Role: {user?.role}.</p>
      </div>
      <div className="card p-6 text-sm text-slate-600">
        Foundation is active. Courses, materials, AI question generation, and assessments will appear here.
      </div>
    </div>
  );
}
