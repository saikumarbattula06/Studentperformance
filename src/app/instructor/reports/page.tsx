'use client';

import { ReportsView } from '@/components/ReportsView';

export default function InstructorReportsPage() {
  return (
    <ReportsView
      scope="instructor"
      heading="Course Reports"
      subheading="Generate and export CSV reports strictly scoped to your assigned courses."
    />
  );
}
