'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { getRoleHome, type Role } from '@/lib/types';
import { AppShell } from './AppShell';
import { useAuth } from './AuthProvider';
import { LoadingState } from './States';

export function ProtectedLayout({
  allowedRoles,
  children,
}: {
  allowedRoles: Role[];
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
    } else if (!allowedRoles.includes(user.role)) {
      router.replace(getRoleHome(user.role));
    }
  }, [user, loading, allowedRoles, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <LoadingState label="Checking your session..." />
      </div>
    );
  }

  if (!user || !allowedRoles.includes(user.role)) {
    return null;
  }

  return <AppShell>{children}</AppShell>;
}
