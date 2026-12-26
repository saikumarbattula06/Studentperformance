'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { QuestionBankNav } from '@/components/question-bank/QuestionBankNav';
import type { QbCourseContext } from '@/components/question-bank/types';
import { ErrorState, LoadingState, NoticeBanner } from '@/components/States';
import { apiFetch, ApiError } from '@/lib/api';
import type { Difficulty } from '@/lib/types';

interface DuplicateItem {
  source: 'DATABASE' | 'FILE';
  matchType: 'EXACT' | 'SIMILAR';
  similarity: number;
  prompt: string;
  questionId?: string;
  rowNumber?: number;
}

interface ValidatedRow {
  rowNumber: number;
  questionText: string;
  options: [string, string, string, string];
  correctIndex: number | null;
  explanation: string;
  difficulty: Difficulty;
  topic: string;
  resolvedTopicId: string | null;
  tags: string[];
  errors: string[];
  isValid: boolean;
  duplicates: DuplicateItem[];
}

interface EditableRow {
  rowNumber: number;
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctIndex: string;
  explanation: string;
  difficulty: string;
  topic: string;
  tags: string;
}

function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function triggerDownload(filename: string, content: string) {
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function QuestionBankImportPage() {
  const [courses, setCourses] = useState<QbCourseContext[]>([]);
  const [courseId, setCourseId] = useState('');
  const [loading, setLoading] = useState(true);
  const [csvText, setCsvText] = useState('');
  const [threshold, setThreshold] = useState(0.72);
  const [importStatus, setImportStatus] = useState<'DRAFT' | 'APPROVED'>('DRAFT');
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  const [editableRows, setEditableRows] = useState<EditableRow[]>([]);
  const [validated, setValidated] = useState<ValidatedRow[] | null>(null);
  const [summary, setSummary] = useState<{ total: number; valid: number; invalid: number; duplicates: number } | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ courses: QbCourseContext[] }>('/api/question-bank/courses');
      setCourses(data.courses);
      if (data.courses.length > 0) setCourseId(data.courses[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load courses');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  const selectedCourse = courses.find((c) => c.id === courseId);

  const downloadTemplate = () => {
    const sampleTopic = selectedCourse?.topics[0]?.title || 'Sample Topic';
    const header = 'questionText,optionA,optionB,optionC,optionD,correctIndex,explanation,difficulty,topic,tags';
    const row1 = [
      'What is the time complexity of looking up a key in a hash table on average?',
      'O(1)',
      'O(log n)',
      'O(n)',
      'O(n log n)',
      '0',
      'Direct hashing maps keys to buckets in constant average time.',
      'EASY',
      sampleTopic,
      'Hashing; Big-O',
    ]
      .map(csvEscape)
      .join(',');
    triggerDownload('question-bank-template.csv', `${header}\r\n${row1}`);
  };

  const handleFileUpload = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setValidated(null);
    setEditableRows([]);
    setSummary(null);
  };

  const applyValidationResult = (res: {
    summary: { total: number; valid: number; invalid: number; duplicates: number };
    rows: ValidatedRow[];
  }) => {
    setSummary(res.summary);
    setValidated(res.rows);
    setEditableRows(
      res.rows.map((r) => ({
        rowNumber: r.rowNumber,
        questionText: r.questionText,
        optionA: r.options[0],
        optionB: r.options[1],
        optionC: r.options[2],
        optionD: r.options[3],
        correctIndex: r.correctIndex === null ? '' : String(r.correctIndex),
        explanation: r.explanation,
        difficulty: r.difficulty,
        topic: r.topic,
        tags: r.tags.join('; '),
      }))
    );
  };

  const handleValidateCsv = async () => {
    if (!courseId || !csvText.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        summary: { total: number; valid: number; invalid: number; duplicates: number };
        rows: ValidatedRow[];
      }>('/api/question-bank/import/validate', {
        method: 'POST',
        body: { courseId, csvText, threshold },
      });
      applyValidationResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Validation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRevalidateEdited = async () => {
    if (!courseId || editableRows.length === 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        summary: { total: number; valid: number; invalid: number; duplicates: number };
        rows: ValidatedRow[];
      }>('/api/question-bank/import/validate', {
        method: 'POST',
        body: { courseId, rows: editableRows, threshold },
      });
      applyValidationResult(res);
      setNotice('Re-validated edited rows.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Re-validation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadErrors = () => {
    if (!validated) return;
    const bad = validated.filter((r) => !r.isValid);
    if (bad.length === 0) return;
    const header = 'rowNumber,errors,questionText,optionA,optionB,optionC,optionD,correctIndex,difficulty,topic,tags';
    const lines = bad.map((r) =>
      [
        r.rowNumber,
        r.errors.join(' | '),
        r.questionText,
        r.options[0],
        r.options[1],
        r.options[2],
        r.options[3],
        r.correctIndex ?? '',
        r.difficulty,
        r.topic,
        r.tags.join('; '),
      ]
        .map(csvEscape)
        .join(',')
    );
    triggerDownload('question-import-errors.csv', [header, ...lines].join('\r\n'));
  };

  const handleCommit = async () => {
    if (!courseId || editableRows.length === 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ message: string; importedCount: number }>(
        '/api/question-bank/import/commit',
        {
          method: 'POST',
          body: {
            courseId,
            rows: editableRows,
            status: importStatus,
            skipDuplicates,
            threshold,
          },
        }
      );
      setNotice(res.message);
      setValidated(null);
      setEditableRows([]);
      setSummary(null);
      setCsvText('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  const updateCell = (idx: number, field: keyof EditableRow, value: string) => {
    setEditableRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  };

  if (loading) return <LoadingState label="Loading courses..." />;
  if (error && courses.length === 0) return <ErrorState message={error} onRetry={loadCourses} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Bulk CSV Question Import</h1>
          <p className="text-sm text-muted-foreground">
            Upload, validate, detect duplicates, fix errors inline, and import validated questions.
          </p>
        </div>
        <button onClick={downloadTemplate} className="btn-secondary">
          <Download className="h-4 w-4" />
          Download CSV Template
        </button>
      </div>

      <QuestionBankNav />

      {notice && <NoticeBanner tone="success" message={notice} onClose={() => setNotice(null)} />}
      {error && <NoticeBanner tone="error" message={error} onClose={() => setError(null)} />}

      <div className="card space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label">Target Course</label>
            <select
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value);
                setValidated(null);
                setSummary(null);
              }}
              className="input"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
            {selectedCourse && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Valid topics: {selectedCourse.topics.map((t) => t.title).join(', ') || 'None yet'}
              </p>
            )}
          </div>
          <div>
            <label className="label">Duplicate Similarity Threshold ({Math.round(threshold * 100)}%)</label>
            <input
              type="range"
              min={0.4}
              max={1}
              step={0.02}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="mt-2 w-full accent-brand-600"
            />
          </div>
          <div>
            <label className="label">Upload CSV File</label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => handleFileUpload(e.target.files?.[0] ?? null)}
              className="input py-1.5 text-xs"
            />
          </div>
        </div>

        <div>
          <label className="label">Or Paste CSV Content</label>
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="questionText,optionA,optionB,optionC,optionD,correctIndex,explanation,difficulty,topic,tags"
            className="input font-mono text-xs"
          />
        </div>

        <div className="flex justify-end">
          <button onClick={handleValidateCsv} disabled={busy || !csvText.trim() || !courseId} className="btn-primary">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
            Validate & Preview
          </button>
        </div>
      </div>

      {summary && validated && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="card p-4">
              <p className="text-xs font-medium text-muted-foreground">Total Rows</p>
              <p className="mt-1 text-2xl font-bold text-foreground">{summary.total}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-medium text-muted-foreground">Valid Rows</p>
              <p className="mt-1 text-2xl font-bold text-emerald-800 dark:text-emerald-300">{summary.valid}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-medium text-muted-foreground">Invalid Rows</p>
              <p className={`mt-1 text-2xl font-bold ${summary.invalid > 0 ? 'text-red-700 dark:text-red-300' : 'text-foreground'}`}>
                {summary.invalid}
              </p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-medium text-muted-foreground">Duplicate Warnings</p>
              <p className={`mt-1 text-2xl font-bold ${summary.duplicates > 0 ? 'text-amber-600' : 'text-foreground'}`}>
                {summary.duplicates}
              </p>
            </div>
          </div>

          <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                Status:
                <select
                  value={importStatus}
                  onChange={(e) => setImportStatus(e.target.value as 'DRAFT' | 'APPROVED')}
                  className="input w-32 py-1 text-xs"
                >
                  <option value="DRAFT">DRAFT</option>
                  <option value="APPROVED">APPROVED</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="rounded border-border text-primary"
                />
                Skip exact duplicates
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {summary.invalid > 0 && (
                <button onClick={handleDownloadErrors} className="btn-danger text-xs">
                  <Download className="h-3.5 w-3.5" />
                  Download Error Report
                </button>
              )}
              <button onClick={handleRevalidateEdited} disabled={busy} className="btn-secondary text-xs">
                Re-Validate Edits
              </button>
              <button
                onClick={handleCommit}
                disabled={busy || summary.invalid > 0 || summary.total === 0}
                className="btn-primary text-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                Commit Import ({summary.valid})
              </button>
            </div>
          </div>

          <div className="card overflow-x-auto">
            <table className="min-w-full divide-y divide-border text-xs">
              <thead className="bg-surface-table text-left font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-3">Row</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 min-w-[220px]">Question Text</th>
                  <th className="px-3 py-3 min-w-[140px]">Options (A–D)</th>
                  <th className="px-3 py-3">Ans</th>
                  <th className="px-3 py-3">Diff</th>
                  <th className="px-3 py-3 min-w-[140px]">Topic</th>
                  <th className="px-3 py-3 min-w-[110px]">Tags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {validated.map((v, idx) => {
                  const row = editableRows[idx];
                  if (!row) return null;
                  return (
                    <tr key={v.rowNumber} className={!v.isValid ? 'bg-red-50/40' : v.duplicates.length > 0 ? 'bg-amber-50/50 dark:bg-amber-950/30' : ''}>
                      <td className="px-3 py-3 font-mono text-muted-foreground">{v.rowNumber}</td>
                      <td className="px-3 py-3 align-top">
                        {v.isValid ? (
                          <Badge tone="green">
                            <CheckCircle2 className="mr-1 h-3 w-3" /> Valid
                          </Badge>
                        ) : (
                          <Badge tone="red">Invalid</Badge>
                        )}
                        {v.errors.length > 0 && (
                          <ul className="mt-1 space-y-0.5 text-[11px] text-red-700 dark:text-red-300">
                            {v.errors.map((err, i) => (
                              <li key={i}>• {err}</li>
                            ))}
                          </ul>
                        )}
                        {v.duplicates.length > 0 && (
                          <div className="mt-1 flex items-start gap-1 text-[11px] text-amber-900 dark:text-amber-200">
                            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>
                              {v.duplicates[0].matchType} ({Math.round(v.duplicates[0].similarity * 100)}%) in{' '}
                              {v.duplicates[0].source}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <textarea
                          rows={2}
                          value={row.questionText}
                          onChange={(e) => updateCell(idx, 'questionText', e.target.value)}
                          className="input text-xs"
                        />
                      </td>
                      <td className="px-3 py-3 align-top space-y-1">
                        {(['optionA', 'optionB', 'optionC', 'optionD'] as const).map((k, optIdx) => (
                          <input
                            key={k}
                            value={row[k]}
                            placeholder={`Opt ${String.fromCharCode(65 + optIdx)}`}
                            onChange={(e) => updateCell(idx, k, e.target.value)}
                            className="input py-1 text-xs"
                          />
                        ))}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <input
                          value={row.correctIndex}
                          onChange={(e) => updateCell(idx, 'correctIndex', e.target.value)}
                          className="input w-12 py-1 text-center text-xs"
                        />
                      </td>
                      <td className="px-3 py-3 align-top">
                        <select
                          value={row.difficulty}
                          onChange={(e) => updateCell(idx, 'difficulty', e.target.value)}
                          className="input py-1 text-xs"
                        >
                          <option value="EASY">EASY</option>
                          <option value="MEDIUM">MEDIUM</option>
                          <option value="HARD">HARD</option>
                        </select>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <input
                          value={row.topic}
                          onChange={(e) => updateCell(idx, 'topic', e.target.value)}
                          className="input py-1 text-xs"
                        />
                      </td>
                      <td className="px-3 py-3 align-top">
                        <input
                          value={row.tags}
                          onChange={(e) => updateCell(idx, 'tags', e.target.value)}
                          placeholder="tag1; tag2"
                          className="input py-1 text-xs"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
