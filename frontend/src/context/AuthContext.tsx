'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  type AuthUser,
  type AuthState,
  subscribeToAuth,
  restoreSession,
  loginWithCredentials,
  logout as authLogout,
  logoutAll as authLogoutAll,
  refreshSession,
  setCurrentUser,
} from '@/lib/auth';
import { writeCachedLanguage, normalizeLanguage } from '@/lib/i18n';

interface AuthContextType extends AuthState {
  login: (identifier: string, pass: string, remember?: boolean) => Promise<{ success: boolean; user?: AuthUser; error?: string; field?: string }>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refresh: () => Promise<string | null>;
  setUser: (user: AuthUser) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authState, setAuthState] = useState<AuthState>({
    user: null,
    accessToken: null,
    isLoading: true,
    isAuthenticated: false,
  });

  useEffect(() => {
    // 1. Subscribe to auth changes
    const unsubscribe = subscribeToAuth((newState) => {
      setAuthState(newState);
      if (newState.user?.preferredLanguage) {
        writeCachedLanguage(normalizeLanguage(newState.user.preferredLanguage));
      }
    });

    // 2. Perform silent session restoration from HttpOnly cookie
    restoreSession().finally(() => {
      // Done restoring
    });

    // 3. Re-attempt session restoration automatically when connectivity returns
    const handleOnline = () => {
      restoreSession().catch(() => {
        // handled silently
      });
    };
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('online', handleOnline);
      unsubscribe();
    };
  }, []);

  const login = async (identifier: string, pass: string, remember = false) => {
    return loginWithCredentials(identifier, pass, remember);
  };

  const logout = async () => {
    await authLogout();
  };

  const logoutAll = async () => {
    await authLogoutAll();
  };

  const refresh = async () => {
    return refreshSession();
  };

  const setUser = (updatedUser: AuthUser) => {
    setCurrentUser(updatedUser);
    if (updatedUser.preferredLanguage) {
      writeCachedLanguage(normalizeLanguage(updatedUser.preferredLanguage));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        ...authState,
        login,
        logout,
        logoutAll,
        refresh,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
