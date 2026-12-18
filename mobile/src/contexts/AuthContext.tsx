import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi, LoginInput, RegisterInput } from '../services/authApi';
import { clearSession, isValidStoredUser, loadSession, saveSession } from '../services/storage';
import { setSessionExpiredHandler, setTokensRefreshedHandler } from '../services/api';
import { AuthTokensPayload, AuthUser } from '../types';
import { unwrapResponse } from '../utils/format';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginInput) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<void>;
  verifyOTP: (identifier: string, otpCode: string) => Promise<AuthTokensPayload | null>;
  resendOTP: (identifier: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Persist tokens+user returned by OTP verification and update state. */
  adoptSession: (data: AuthTokensPayload | null) => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    loadSession()
      .then(async ({ user: saved, hasTokens }) => {
        if (!active) return;
        if (saved) setUser(saved);
        setIsLoading(false);

        // Background verification against `/api/auth/me` ensures role/verification stays current.
        if (hasTokens) {
          try {
            const res = await authApi.me();
            const me = unwrapResponse<{ user?: AuthUser }>(res)?.user;
            if (active && me && isValidStoredUser(me)) {
              setUser(me);
              await saveSession({}, me);
            }
          } catch {
            // Transient offline errors keep the cached session; 401 is handled by onSessionExpired.
          }
        }
      })
      .catch(() => {
        if (active) setIsLoading(false);
      });

    setSessionExpiredHandler(() => {
      clearSession().catch(() => {});
      setUser(null);
    });
    setTokensRefreshedHandler(async (tokens) => {
      await saveSession(tokens, null);
    });

    return () => {
      active = false;
      setSessionExpiredHandler(null);
      setTokensRefreshedHandler(null);
    };
  }, []);

  const login = useCallback(async (input: LoginInput): Promise<AuthUser> => {
    const res = await authApi.login(input);
    const data = unwrapResponse<AuthTokensPayload>(res);
    if (!data?.user || !isValidStoredUser(data.user)) {
      throw new Error('Unexpected authentication response from server.');
    }
    await saveSession(data, data.user);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (input: RegisterInput): Promise<void> => {
    await authApi.register(input);
  }, []);

  const verifyOTP = useCallback(
    async (identifier: string, otpCode: string): Promise<AuthTokensPayload | null> => {
      const res = await authApi.verifyOTP(identifier, otpCode);
      return unwrapResponse<AuthTokensPayload>(res);
    },
    []
  );

  const resendOTP = useCallback(async (identifier: string): Promise<void> => {
    await authApi.resendOTP(identifier);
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
      const u = unwrapResponse<{ user?: AuthUser }>(res)?.user;
      if (u && isValidStoredUser(u)) {
        setUser(u);
        await saveSession({}, u);
      }
    } catch {
      // Keep cached user on transient failure
    }
  }, []);

  const adoptSession = useCallback(
    async (data: AuthTokensPayload | null): Promise<AuthUser | null> => {
      if (!data) return null;
      const validUser = data.user && isValidStoredUser(data.user) ? data.user : null;
      await saveSession(data, validUser);
      if (validUser) setUser(validUser);
      return validUser;
    },
    []
  );

  const value = useMemo<AuthContextValue>(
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

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
