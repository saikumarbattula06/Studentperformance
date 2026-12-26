'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '@/lib/api';
import type { Role, User } from '@/lib/types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  refreshUser: () => Promise<User | null>;
  signup: (name: string, email: string, password: string) => Promise<User>;
  login: (email: string, password: string, expectedRole?: Role) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const data = await apiFetch<{ user: User }>('/api/auth/me');
      setUser(data.user);
      return data.user;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setUser(null);
        return null;
      }
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const signup = useCallback(async (name: string, email: string, password: string): Promise<User> => {
    const data = await apiFetch<{ user: User }>('/api/auth/signup', {
      method: 'POST',
      body: { name, email, password },
    });
    setUser(data.user);
    return data.user;
  }, []);

  const login = useCallback(async (email: string, password: string, expectedRole?: Role): Promise<User> => {
    const data = await apiFetch<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: expectedRole ? { email, password, expectedRole } : { email, password },
    });
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser, signup, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
