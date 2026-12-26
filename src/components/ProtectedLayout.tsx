'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { getRoleHome, type Role } from '@/lib/types';
import { AppShell } from './AppShell';
import { useAuth } from './AuthProvider';
import { LoadingState } from './States';

export function ProtectedLayout({
  allowedRoles,
  loginPath = '/login',
  publicPaths = [],
  children,
}: {
  allowedRoles: Role[];
  loginPath?: string;
  publicPaths?: string[];
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname() ?? '';

  const isPublicPath = publicPaths.includes(pathname);

  useEffect(() => {
    if (isPublicPath || loading) return;
    if (!user) {
      router.replace(loginPath);
    } else if (!allowedRoles.includes(user.role)) {
      router.replace(getRoleHome(user.role));
    }
  }, [user, loading, allowedRoles, loginPath, isPublicPath, router]);

  if (isPublicPath) {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <LoadingState label="Checking your session..." />
      </div>
    );
  }

  if (!user || !allowedRoles.includes(user.role)) {
    return null;
  }

  return <AppShell>{children}</AppShell>;
}
