'use client';

import { ReportsView } from '@/components/ReportsView';

export default function AdminReportsPage() {
  return (
    <ReportsView
      scope="admin"
      heading="Platform Reports"
      subheading="Generate and export CSV reports across all courses, students, assessments, and topics."
    />
  );
}
