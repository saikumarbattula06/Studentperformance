'use client';

import { Award, Download, Loader2, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/Badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { useToast } from '@/components/ui/ToastProvider';
import { apiFetch, ApiError, downloadCsv } from '@/lib/api';

interface CertificateItem {
  id: string;
  certificateCode: string;
  title: string;
  completionPercent: number;
  issuedAt: string;
}

interface CourseOpt {
  id: string;
  code: string;
  title: string;
}

export default function StudentCertificatesPage() {
  const toast = useToast();
  const [certificates, setCertificates] = useState<CertificateItem[]>([]);
  const [courses, setCourses] = useState<CourseOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [gRes, cRes] = await Promise.all([
        apiFetch<{ certificates: CertificateItem[] }>('/api/achievements/me'),
        apiFetch<{ courses: CourseOpt[] }>('/api/student/courses'),
      ]);
      setCertificates(gRes.certificates);
      setCourses(cRes.courses);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load certificates');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const claim = async (course: CourseOpt) => {
    setClaimingId(course.id);
    try {
      await apiFetch(`/api/achievements/certificates/courses/${course.id}`, { method: 'POST' });
      toast.success('Certificate issued', `${course.code} completion certificate is ready.`);
      await load();
    } catch (err) {
      toast.error(
        'Not yet eligible',
        err instanceof ApiError ? err.message : 'Complete required course assessments first.'
      );
    } finally {
      setClaimingId(null);
    }
  };

  if (loading) return <LoadingState label="Loading certificates..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
          <Award className="h-6 w-6 text-brand-600 dark:text-brand-400" />
          Certificates
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Claim and download verifiable PDF completion certificates for your enrolled courses.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-foreground">Issued Certificates</h2>
        {certificates.length === 0 ? (
          <EmptyState
            title="No certificates issued yet"
            description="Complete a course's published assessments and claim your certificate below."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {certificates.map((cert) => (
              <div key={cert.id} className="card flex flex-col justify-between gap-4 p-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="green">Verified</Badge>
                    <span className="font-mono text-xs text-muted-foreground">
                      {cert.certificateCode}
                    </span>
                  </div>
                  <h3 className="mt-3 text-lg font-bold text-foreground">
                    {cert.title}
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Completion: {cert.completionPercent}% · Issued{' '}
                    {new Date(cert.issuedAt).toLocaleDateString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `/api/achievements/certificates/${cert.id}/pdf`,
                      `${cert.certificateCode}.pdf`
                    )
                  }
                  className="btn-primary w-fit"
                >
                  <Download className="h-4 w-4" />
                  Download PDF
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-foreground">Check Eligibility</h2>
        {courses.length === 0 ? (
          <EmptyState title="No enrolled courses" description="Enroll in a course to earn certificates." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => (
              <div key={c.id} className="card flex flex-col justify-between gap-3 p-5">
                <div>
                  <Badge tone="blue">{c.code}</Badge>
                  <h3 className="mt-2 font-semibold text-foreground">{c.title}</h3>
                </div>
                <button
                  type="button"
                  disabled={claimingId === c.id}
                  onClick={() => claim(c)}
                  className="btn-secondary w-full text-xs"
                >
                  {claimingId === c.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  Claim Certificate
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
