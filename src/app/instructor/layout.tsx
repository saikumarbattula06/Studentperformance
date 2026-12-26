import { ProtectedLayout } from '@/components/ProtectedLayout';

export default function InstructorLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedLayout
      allowedRoles={['INSTRUCTOR']}
      loginPath="/instructor/login"
      publicPaths={['/instructor/login']}
    >
      {children}
    </ProtectedLayout>
  );
}
