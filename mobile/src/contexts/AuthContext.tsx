import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi, LoginInput, RegisterInput } from '../services/authApi';
import { clearSession, loadSession, saveSession } from '../services/storage';
import { setSessionExpiredHandler } from '../services/api';
import { AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginInput) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<any>;
  verifyOTP: (identifier: string, otpCode: string) => Promise<any>;
  resendOTP: (identifier: string) => Promise<any>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Persist tokens+user returned by OTP verification and update state. */
  adoptSession: (data: any) => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { user: saved } = await loadSession();
      if (saved) setUser(saved);
      setIsLoading(false);
    })();
    setSessionExpiredHandler(() => setUser(null));
    return () => setSessionExpiredHandler(null);
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const res = await authApi.login(input);
    const data = (res as any)?.data ?? res;
    const loggedInUser = data?.user as AuthUser;
    await saveSession(data, loggedInUser);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    return authApi.register(input);
  }, []);

  const verifyOTP = useCallback(async (identifier: string, otpCode: string) => {
    return authApi.verifyOTP(identifier, otpCode);
  }, []);

  const resendOTP = useCallback(async (identifier: string) => {
    return authApi.resendOTP(identifier);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      await clearSession();
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await authApi.me();
      const u = (res as any)?.data?.user ?? (res as any)?.user;
      if (u) {
        setUser(u);
        const { saveSession } = await import('../services/storage');
        await saveSession({}, u);
      }
    } catch {
      // keep cached user on transient failure
    }
  }, []);

  const adoptSession = useCallback(async (data: any) => {
    const u = (data?.user ?? data?.data?.user) as AuthUser | undefined;
    await saveSession(data?.data ?? data, u ?? null);
    if (u) setUser(u);
    return u ?? null;
  }, []);

  const value = useMemo(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      login,
      register,
      verifyOTP,
      resendOTP,
      logout,
      refreshUser,
      adoptSession,
    }),
    [user, isLoading, login, register, verifyOTP, resendOTP, logout, refreshUser, adoptSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
