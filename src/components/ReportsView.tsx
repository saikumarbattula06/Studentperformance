'use client';

import { Download, FileSpreadsheet, Filter, Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError, downloadCsv } from '@/lib/api';

type ReportType = 'courses' | 'students' | 'assessments' | 'topics';

interface ReportColumn {
  key: string;
  label: string;
}

interface ReportSummaryMetric {
  label: string;
  value: string | number;
}

interface ReportResponse {
  type: ReportType;
  title: string;
  generatedAt: string;
  availableCourses: Array<{ id: string; code: string; title: string }>;
  availableStudents: Array<{ id: string; name: string; email: string }>;
  summary: ReportSummaryMetric[];
  columns: ReportColumn[];
  rows: Array<Record<string, string | number | boolean | null>>;
}

const REPORT_TYPE_OPTIONS: Array<{ value: ReportType; label: string; description: string }> = [
  { value: 'courses', label: 'Course Performance', description: 'Enrollment, topic, attempt, and pass-rate totals by course.' },
  { value: 'students', label: 'Student Performance', description: 'Per-student scores, pass rates, and standing across courses.' },
  { value: 'assessments', label: 'Assessment Attempts', description: 'Detailed attempt history, scores, release status, and timestamps.' },
  { value: 'topics', label: 'Topic Accuracy', description: 'Topic-level accuracy highlighting weak areas below 50%.' },
];

export function ReportsView({
  scope,
  heading,
  subheading,
}: {
  scope: 'admin' | 'instructor';
  heading: string;
  subheading: string;
}) {
  const basePath = scope === 'admin' ? '/api/admin/reports' : '/api/instructor/reports';

  const [reportType, setReportType] = useState<ReportType>('courses');
  const [courseId, setCourseId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const buildQuery = useCallback(() => {
    const params = new URLSearchParams();
    params.set('type', reportType);
    if (courseId) params.set('courseId', courseId);
    if (studentId) params.set('studentId', studentId);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    return params.toString();
  }, [reportType, courseId, studentId, dateFrom, dateTo]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ReportResponse>(`${basePath}?${buildQuery()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load report');
    } finally {
      setLoading(false);
    }
  }, [basePath, buildQuery]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExportCsv = async () => {
    setExporting(true);
    setNotice(null);
    setError(null);
    try {
      const dateTag = new Date().toISOString().slice(0, 10);
      await downloadCsv(`${basePath}/export?${buildQuery()}`, `${scope}-${reportType}-${dateTag}.csv`);
      setNotice(`Exported ${reportType} report as CSV.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not export CSV report');
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setExporting(true);
    setNotice(null);
    setError(null);
    try {
      const dateTag = new Date().toISOString().slice(0, 10);
      await downloadCsv(`${basePath}/export-pdf?${buildQuery()}`, `${scope}-${reportType}-${dateTag}.pdf`);
      setNotice(`Exported ${reportType} report as PDF.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not export PDF report');
    } finally {
      setExporting(false);
    }
  };

  const handleClearFilters = () => {
    setCourseId('');
    setStudentId('');
    setDateFrom('');
    setDateTo('');
  };

  const renderCell = (key: string, value: string | number | boolean | null) => {
    if (value === null || value === undefined || value === '') {
      return <span className="text-muted-foreground">—</span>;
    }
    if (key === 'courseCode') {
      return <Badge tone="blue">{String(value)}</Badge>;
    }
    if (key === 'riskLevel') {
      const str = String(value);
      const tone = str.startsWith('At Risk') ? 'red' : str === 'Needs Attention' ? 'amber' : 'green';
      return <Badge tone={tone}>{str}</Badge>;
    }
    if (key === 'status' && (value === 'Active' || value === 'Satisfactory' || value === 'SUBMITTED')) {
      return <Badge tone="green">{String(value)}</Badge>;
    }
    if (key === 'status' && (value === 'Inactive' || value === 'Weak (<50%)' || value === 'EXPIRED')) {
      return <Badge tone="red">{String(value)}</Badge>;
    }
    if (key === 'passed' || key === 'resultsReleased') {
      return <Badge tone={value === 'Yes' ? 'green' : 'slate'}>{String(value)}</Badge>;
    }
    if (key === 'averageScore' || key === 'passRate' || key === 'percentage') {
      return <span className="font-medium text-foreground">{String(value)}%</span>;
    }
    return <span>{String(value)}</span>;
  };

  const hasFilters = Boolean(courseId || studentId || dateFrom || dateTo);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <FileSpreadsheet className="h-6 w-6 text-primary" />
            {heading}
          </h1>
          <p className="text-sm text-muted-foreground">{subheading}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={loadReport} disabled={loading} className="btn-secondary">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button onClick={handleExportPdf} disabled={exporting || loading} className="btn-secondary">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Export PDF
          </button>
          <button onClick={handleExportCsv} disabled={exporting || loading} className="btn-primary">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Export CSV
          </button>
        </div>
      </div>

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <ErrorState message={error} onRetry={loadReport} />}

      {/* Report type selector */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {REPORT_TYPE_OPTIONS.map((opt) => {
          const active = reportType === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setReportType(opt.value)}
              className={`card p-4 text-left transition ${
                active
                  ? 'border-brand-500 bg-brand-50/50 ring-2 ring-brand-500/20'
                  : 'hover:border-border'
              }`}
            >
              <p className={`text-sm font-semibold ${active ? 'text-primary' : 'text-foreground'}`}>
                {opt.label}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{opt.description}</p>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="card space-y-3 p-4">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <Filter className="h-3.5 w-3.5" />
            Filters
          </span>
          {hasFilters && (
            <button onClick={handleClearFilters} className="text-xs font-medium text-primary hover:underline">
              Clear filters
            </button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label">Course</label>
            <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="input">
              <option value="">All accessible courses</option>
              {(data?.availableCourses || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Student</label>
            <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="input">
              <option value="">All students</option>
              {(data?.availableStudents || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.email})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Submitted From</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="input" />
          </div>
          <div>
            <label className="label">Submitted To</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="input" />
          </div>
        </div>
      </div>

      {/* Summary KPIs */}
      {data && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {data.summary.map((metric) => (
            <div key={metric.label} className="card p-4">
              <p className="text-xs font-medium text-muted-foreground">{metric.label}</p>
              <p className="mt-1 text-2xl font-bold text-foreground">{metric.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Table preview */}
      {loading ? (
        <LoadingState label="Generating report from PostgreSQL..." />
      ) : !data || data.rows.length === 0 ? (
        <EmptyState
          title="No matching records"
          description="Try widening your date range or clearing filters to view report data."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-table px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">{data.title}</h2>
              <p className="text-[11px] text-muted-foreground">
                {data.rows.length} row(s) · Generated {new Date(data.generatedAt).toLocaleString()}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border text-sm">
              <thead className="bg-surface-table text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  {data.columns.map((col) => (
                    <th key={col.key} className="whitespace-nowrap px-4 py-3">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-surface-table/70">
                    {data.columns.map((col) => (
                      <td key={col.key} className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {renderCell(col.key, row[col.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
