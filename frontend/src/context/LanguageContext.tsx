'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { updateUserPreferences, type AuthMutationResult, type AuthUser } from '@/lib/auth';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_CACHE_KEY,
  SUPPORTED_LANGUAGES,
  getLanguageMeta,
  getOrderedLanguages,
  normalizeLanguage,
  readCachedLanguage,
  t as translateWithLang,
  writeCachedLanguage,
  type LanguageMetadata,
  type SupportedLanguage,
  type TranslateFallbackOrVars,
  type TranslationKey,
  type TranslationVars,
} from '@/lib/i18n';

export interface LanguageChangeResult {
  language: SupportedLanguage;
  success: boolean;
  error?: string;
}

export interface LanguageContextValue {
  language: SupportedLanguage;
  setLanguage: (next: SupportedLanguage | string) => Promise<LanguageChangeResult>;
  t: (
    key: TranslationKey | (string & {}),
    fallbackOrVars?: TranslateFallbackOrVars,
    vars?: TranslationVars
  ) => string;
  isSavingLanguage: boolean;
  isHydrated: boolean;
  languages: readonly LanguageMetadata[];
  orderedLanguages: readonly LanguageMetadata[];
  currentLanguageMeta: LanguageMetadata;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

function applyHtmlDocumentLanguage(lang: SupportedLanguage): void {
  if (typeof document === 'undefined') return;
  if (document.documentElement) {
    document.documentElement.lang = lang;
  }
}

/**
 * Resolve the language a web session should start with: the authenticated
 * account's `preferredLanguage` when present and supported, otherwise the
 * guest's locally cached choice.
 */
export function resolveInitialWebLanguage(
  user?: Pick<AuthUser, 'preferredLanguage'> | null
): SupportedLanguage {
  const preferred = user?.preferredLanguage;
  return preferred === 'am' || preferred === 'om' || preferred === 'en'
    ? preferred
    : readCachedLanguage();
}

export interface PerformWebLanguageChangeParams {
  next: SupportedLanguage | string;
  previous: SupportedLanguage;
  isAuthenticated: boolean;
  user: AuthUser | null;
  applyLocal: (lang: SupportedLanguage, persist?: boolean) => void;
  setUser: (user: AuthUser) => void;
  syncPreference: (
    payload: { preferredLanguage: SupportedLanguage }
  ) => Promise<AuthMutationResult<AuthUser>>;
  isLatestSeq: () => boolean;
}

/**
 * Core language-switch flow shared by the provider and tests: apply locally
 * right away, persist to the account preference only when authenticated, and
 * roll back to `previous` if the preference sync fails or throws.
 */
export async function performWebLanguageChange({
  next,
  previous,
  isAuthenticated,
  user,
  applyLocal,
  setUser,
  syncPreference,
  isLatestSeq,
}: PerformWebLanguageChangeParams): Promise<LanguageChangeResult> {
  const target = normalizeLanguage(next);

  if (!isLatestSeq()) {
    return {
      language: previous,
      success: false,
      error: translateWithLang(previous, 'settings.saveError'),
    };
  }

  applyLocal(target, true);

  if (!isAuthenticated) {
    return { language: target, success: true };
  }

  try {
    const res = await syncPreference({ preferredLanguage: target });
    const latest = isLatestSeq();
    if (!res.success) {
      if (latest) {
        applyLocal(previous, true);
      }
      return {
        language: latest ? previous : target,
        success: false,
        error: res.error || translateWithLang(previous, 'settings.saveError'),
      };
    }

    if (latest) {
      if (res.data) {
        setUser({
          ...res.data,
          preferredLanguage: normalizeLanguage(res.data.preferredLanguage || target),
        });
      } else if (user) {
        setUser({ ...user, preferredLanguage: target });
      }
    }

    return { language: target, success: true };
  } catch {
    if (isLatestSeq()) {
      applyLocal(previous, true);
    }
    return {
      language: isLatestSeq() ? previous : target,
      success: false,
      error: translateWithLang(previous, 'settings.saveError'),
    };
  }
}

export function LanguageProvider({
  children,
  initialLanguage,
  syncPreference = updateUserPreferences,
}: {
  children: React.ReactNode;
  initialLanguage?: SupportedLanguage;
  syncPreference?: typeof updateUserPreferences;
}) {
  const { user, isAuthenticated, setUser } = useAuth();
  const [language, setLanguageState] = useState<SupportedLanguage>(() =>
    initialLanguage ? normalizeLanguage(initialLanguage) : DEFAULT_LANGUAGE
  );
  const [isHydrated, setIsHydrated] = useState(Boolean(initialLanguage));
  const [isSavingLanguage, setIsSavingLanguage] = useState(false);

  const languageRef = useRef<SupportedLanguage>(language);
  const inFlightRef = useRef<number>(0);
  const mutationSeqRef = useRef<number>(0);
  const hasSyncedUserRef = useRef<boolean>(false);

  const applyLanguageLocally = useCallback((next: SupportedLanguage, persistCache = true) => {
    languageRef.current = next;
    setLanguageState(next);
    if (persistCache) {
      writeCachedLanguage(next);
    }
    applyHtmlDocumentLanguage(next);
  }, []);

  // Hydrate initial guest or previously cached language from localStorage on mount.
  useEffect(() => {
    const cached = initialLanguage ? normalizeLanguage(initialLanguage) : readCachedLanguage();
    if (!hasSyncedUserRef.current && inFlightRef.current === 0) {
      applyLanguageLocally(cached, false);
    }
    setIsHydrated(true);
  }, [applyLanguageLocally, initialLanguage]);

  // Keep <html lang="..."> aligned with reactive state on every transition.
  useEffect(() => {
    applyHtmlDocumentLanguage(language);
  }, [language]);

  // Initialize from authenticated account preference once user loads or changes.
  useEffect(() => {
    if (user) {
      hasSyncedUserRef.current = true;
      if (inFlightRef.current === 0) {
        applyLanguageLocally(resolveInitialWebLanguage(user), true);
      }
    } else {
      hasSyncedUserRef.current = false;
    }
  }, [user, applyLanguageLocally]);

  // Sync guest language switches across browser tabs.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LANGUAGE_CACHE_KEY || isAuthenticated) return;
      const synced = normalizeLanguage(event.newValue);
      applyLanguageLocally(synced, false);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [isAuthenticated, applyLanguageLocally]);

  const setLanguage = useCallback(
    async (next: SupportedLanguage | string): Promise<LanguageChangeResult> => {
      const prev = languageRef.current;
      const seq = ++mutationSeqRef.current;

      if (isAuthenticated) {
        inFlightRef.current += 1;
        setIsSavingLanguage(true);
      }
      try {
        return await performWebLanguageChange({
          next,
          previous: prev,
          isAuthenticated,
          user,
          applyLocal: applyLanguageLocally,
          setUser,
          syncPreference: (payload) => syncPreference(payload),
          isLatestSeq: () => mutationSeqRef.current === seq,
        });
      } finally {
        if (isAuthenticated) {
          inFlightRef.current = Math.max(0, inFlightRef.current - 1);
          if (inFlightRef.current === 0) {
            setIsSavingLanguage(false);
          }
        }
      }
    },
    [applyLanguageLocally, isAuthenticated, setUser, syncPreference, user]
  );

  const t = useCallback(
    (
      key: TranslationKey | (string & {}),
      fallbackOrVars?: TranslateFallbackOrVars,
      vars?: TranslationVars
    ) => translateWithLang(language, key, fallbackOrVars, vars),
    [language]
  );

  const orderedLanguages = useMemo(() => getOrderedLanguages(), []);
  const currentLanguageMeta = useMemo(() => getLanguageMeta(language), [language]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      t,
      isSavingLanguage,
      isHydrated,
      languages: SUPPORTED_LANGUAGES,
      orderedLanguages,
      currentLanguageMeta,
    }),
    [language, setLanguage, t, isSavingLanguage, isHydrated, orderedLanguages, currentLanguageMeta]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}

/**
 * Optional hook for widgets rendered inside standalone tests without LanguageProvider.
 */
export function useOptionalLanguage(): LanguageContextValue | null {
  return useContext(LanguageContext) ?? null;
}

/**
 * Provider-safe translation hook. Falls back to English when no
 * LanguageProvider is present (e.g. standalone SSR tests).
 */
export function useT(): LanguageContextValue['t'] {
  const ctx = useOptionalLanguage();
  return useMemo(
    () =>
      ctx?.t ??
      ((key: TranslationKey | (string & {}), fallbackOrVars?: TranslateFallbackOrVars, vars?: TranslationVars) =>
        translateWithLang('en', key, fallbackOrVars, vars)),
    [ctx]
  );
}
