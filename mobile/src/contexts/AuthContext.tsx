import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi, LoginInput, RegisterInput } from '../services/authApi';
import { clearSession, isValidStoredUser, loadSession, saveSession } from '../services/storage';
import { setSessionExpiredHandler, setTokensRefreshedHandler } from '../services/api';
import { disconnectSocket } from '../services/socketClient';
import { clearOfflineActionsForUser, flushOfflineActions } from '../services/offlineActionQueue';
import { resetMobileAutoLocationSession } from '../services/autoLocationSession';
import { clearPushTokenOnSignOut } from '../services/pushNotifications';
import { AuthTokensPayload, AuthUser } from '../types';
import { unwrapResponse } from '../utils/format';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginInput) => Promise<AuthUser>;
  loginWithGoogle: (credential: string, redirectUri?: string) => Promise<AuthUser>;
  linkGoogle: (credential: string, password: string, redirectUri?: string) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<void>;
  verifyOTP: (identifier: string, otpCode: string) => Promise<AuthTokensPayload | null>;
  resendOTP: (identifier: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateUserState: (nextUser: AuthUser) => Promise<void>;
  /** Persist tokens+user returned by OTP verification and update state. */
  adoptSession: (data: AuthTokensPayload | null) => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const userIdRef = React.useRef<string | null>(null);

  useEffect(() => {
    userIdRef.current = user?.id ?? null;
    if (user?.id) {
      void flushOfflineActions(user.id).catch(() => {});
    }
  }, [user?.id]);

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
      const prevId = userIdRef.current;
      disconnectSocket();
      clearSession().catch(() => {});
      if (prevId) clearOfflineActionsForUser(prevId).catch(() => {});
      resetMobileAutoLocationSession();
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
    await saveSession(data, data.user, { persist: Boolean(input.rememberMe) });
    setUser(data.user);
    return data.user;
  }, []);

  const loginWithGoogle = useCallback(
    async (credential: string, redirectUri?: string): Promise<AuthUser> => {
      const res = await authApi.googleAuth(credential, redirectUri);
      const data = unwrapResponse<AuthTokensPayload>(res);
      if (!data?.user || !isValidStoredUser(data.user)) {
        throw new Error('Unexpected Google authentication response.');
      }
      await saveSession(data, data.user, { persist: true });
      setUser(data.user);
      return data.user;
    },
    []
  );

  const linkGoogle = useCallback(
    async (credential: string, password: string, redirectUri?: string): Promise<AuthUser> => {
      const res = await authApi.googleLink(credential, password, redirectUri);
      const data = unwrapResponse<AuthTokensPayload>(res);
      if (!data?.user || !isValidStoredUser(data.user)) {
        throw new Error('Unexpected account linking response.');
      }
      await saveSession(data, data.user, { persist: true });
      setUser(data.user);
      return data.user;
    },
    []
  );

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
    const prevId = userIdRef.current;
    disconnectSocket();
    try {
      await clearPushTokenOnSignOut().catch(() => {});
      await authApi.logout();
    } finally {
      await clearSession();
      if (prevId) await clearOfflineActionsForUser(prevId);
      resetMobileAutoLocationSession();
      setUser(null);
    }
  }, []);

  const updateUserState = useCallback(async (nextUser: AuthUser) => {
    if (!isValidStoredUser(nextUser)) return;
    setUser(nextUser);
    await saveSession({}, nextUser);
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
      await saveSession(data, validUser, { persist: true });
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
      loginWithGoogle,
      linkGoogle,
      register,
      verifyOTP,
      resendOTP,
      logout,
      refreshUser,
      updateUserState,
      adoptSession,
    }),
    [
      user,
      isLoading,
      login,
      loginWithGoogle,
      linkGoogle,
      register,
      verifyOTP,
      resendOTP,
      logout,
      refreshUser,
      updateUserState,
      adoptSession,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
