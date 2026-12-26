'use client';

import { Building2, Plus, Upload } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';

interface Institution {
  id: string;
  name: string;
  code: string;
  domain: string | null;
  _count: { departments: number; users: number; courses: number };
}

interface Department {
  id: string;
  name: string;
  code: string;
  institution: { code: string } | null;
  _count: { users: number; courses: number };
}

interface AcademicYear {
  id: string;
  name: string;
  isCurrent: boolean;
  semesters: Array<{ id: string; name: string; termNumber: number }>;
}

export default function AdminInstitutionsPage() {
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [instForm, setInstForm] = useState({ name: '', code: '', domain: '' });
  const [deptForm, setDeptForm] = useState({ name: '', code: '', institutionId: '' });
  const [bulkCsv, setBulkCsv] = useState('name,email,role\n');
  const [bulkRole, setBulkRole] = useState<'STUDENT' | 'INSTRUCTOR'>('STUDENT');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [iRes, dRes, yRes] = await Promise.all([
        apiFetch<{ institutions: Institution[] }>('/api/institutions'),
        apiFetch<{ departments: Department[] }>('/api/institutions/departments'),
        apiFetch<{ academicYears: AcademicYear[] }>('/api/institutions/academic-years'),
      ]);
      setInstitutions(iRes.institutions);
      setDepartments(dRes.departments);
      setYears(yRes.academicYears);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load academic structure');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addInstitution = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/institutions', { method: 'POST', body: instForm });
      setInstForm({ name: '', code: '', domain: '' });
      setNotice('Institution created.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create institution');
    }
  };

  const addDepartment = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/institutions/departments', {
        method: 'POST',
        body: { ...deptForm, institutionId: deptForm.institutionId || null },
      });
      setDeptForm({ name: '', code: '', institutionId: '' });
      setNotice('Department created.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create department');
    }
  };

  const runBulkImport = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ createdCount: number; skippedCount: number }>(
        '/api/institutions/bulk-import-users',
        { method: 'POST', body: { csvText: bulkCsv, defaultRole: bulkRole } }
      );
      setNotice(`Imported ${res.createdCount} account(s), skipped ${res.skippedCount}.`);
      setBulkCsv('name,email,role\n');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Bulk import failed');
    }
  };

  if (loading) return <LoadingState label="Loading academic hierarchy..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <Building2 className="h-6 w-6 text-primary" />
          Institutions, Departments & Bulk Import
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage multi-institution readiness, departments, academic years/semesters, and bulk student/instructor onboarding.
        </p>
      </div>

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={load} />}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card space-y-4 p-5">
          <h2 className="text-sm font-semibold text-foreground">Institutions ({institutions.length})</h2>
          <form onSubmit={addInstitution} className="grid gap-2 sm:grid-cols-3">
            <input required value={instForm.name} onChange={(e) => setInstForm({ ...instForm, name: e.target.value })} placeholder="Institution Name" className="input sm:col-span-2" />
            <input required value={instForm.code} onChange={(e) => setInstForm({ ...instForm, code: e.target.value })} placeholder="CODE" className="input uppercase" />
            <input value={instForm.domain} onChange={(e) => setInstForm({ ...instForm, domain: e.target.value })} placeholder="domain.edu (optional)" className="input sm:col-span-2" />
            <button type="submit" className="btn-primary text-xs"><Plus className="h-3.5 w-3.5" /> Add</button>
          </form>
          {institutions.length === 0 ? (
            <EmptyState title="Single-institution default active" description="Add an institution above to enable multi-tenant isolation." />
          ) : (
            <ul className="divide-y divide-border text-sm">
              {institutions.map((i) => (
                <li key={i.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <Badge tone="purple">{i.code}</Badge> <span className="font-medium">{i.name}</span>
                  </div>
                  <span className="text-xs text-muted-foreground">{i._count.departments} depts · {i._count.courses} courses</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card space-y-4 p-5">
          <h2 className="text-sm font-semibold text-foreground">Departments ({departments.length})</h2>
          <form onSubmit={addDepartment} className="grid gap-2 sm:grid-cols-3">
            <input required value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} placeholder="Department Name" className="input sm:col-span-2" />
            <input required value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} placeholder="CS" className="input uppercase" />
            <select value={deptForm.institutionId} onChange={(e) => setDeptForm({ ...deptForm, institutionId: e.target.value })} className="input sm:col-span-2">
              <option value="">Default Institution</option>
              {institutions.map((i) => <option key={i.id} value={i.id}>{i.code} — {i.name}</option>)}
            </select>
            <button type="submit" className="btn-primary text-xs"><Plus className="h-3.5 w-3.5" /> Add</button>
          </form>
          {departments.length === 0 ? (
            <EmptyState title="No departments yet" />
          ) : (
            <ul className="divide-y divide-border text-sm">
              {departments.map((d) => (
                <li key={d.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <Badge tone="blue">{d.code}</Badge> <span className="font-medium">{d.name}</span>
                  </div>
                  <span className="text-xs text-muted-foreground">{d._count.users} users · {d._count.courses} courses</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="card space-y-3 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">Academic Years & Semesters ({years.length})</h2>
        </div>
        {years.length === 0 ? (
          <p className="text-xs text-muted-foreground">No academic years configured yet. Use `POST /api/institutions/academic-years` or seed data.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {years.map((y) => (
              <div key={y.id} className="rounded-lg border border-border p-3 text-xs">
                <p className="font-semibold text-foreground">{y.name} {y.isCurrent && <Badge tone="green">Current</Badge>}</p>
                <p className="mt-1 text-muted-foreground">{y.semesters.map((s) => s.name).join(', ') || 'No semesters'}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={runBulkImport} className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Upload className="h-4 w-4 text-primary" /> Bulk Import Students / Instructors (CSV)
          </h2>
          <select value={bulkRole} onChange={(e) => setBulkRole(e.target.value as 'STUDENT' | 'INSTRUCTOR')} className="input w-40 py-1 text-xs">
            <option value="STUDENT">Default: Student</option>
            <option value="INSTRUCTOR">Default: Instructor</option>
          </select>
        </div>
        <textarea rows={4} value={bulkCsv} onChange={(e) => setBulkCsv(e.target.value)} className="input font-mono text-xs" />
        <div className="flex justify-end">
          <button type="submit" className="btn-primary text-xs">Run Bulk Import</button>
        </div>
      </form>
    </div>
  );
}
