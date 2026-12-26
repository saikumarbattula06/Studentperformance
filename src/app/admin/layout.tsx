import { ProtectedLayout } from '@/components/ProtectedLayout';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedLayout allowedRoles={['ADMIN']} loginPath="/admin/login" publicPaths={['/admin/login']}>
      {children}
    </ProtectedLayout>
  );
}
