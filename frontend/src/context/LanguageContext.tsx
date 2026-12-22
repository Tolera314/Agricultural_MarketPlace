'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { updateUserPreferences } from '@/lib/auth';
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
  type TranslationKey,
} from '@/lib/i18n';

export interface LanguageChangeResult {
  language: SupportedLanguage;
  success: boolean;
  error?: string;
}

export interface LanguageContextValue {
  language: SupportedLanguage;
  setLanguage: (next: SupportedLanguage | string) => Promise<LanguageChangeResult>;
  t: (key: TranslationKey | (string & {}), fallback?: string) => string;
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
        const accountLang = normalizeLanguage(user.preferredLanguage);
        applyLanguageLocally(accountLang, true);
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
      const target = normalizeLanguage(next);
      const prev = languageRef.current;
      const seq = ++mutationSeqRef.current;

      applyLanguageLocally(target, true);

      if (!isAuthenticated) {
        return { language: target, success: true };
      }

      inFlightRef.current += 1;
      setIsSavingLanguage(true);
      try {
        const res = await syncPreference({ preferredLanguage: target });
        if (!res.success) {
          if (mutationSeqRef.current === seq) {
            applyLanguageLocally(prev, true);
          }
          return {
            language: mutationSeqRef.current === seq ? prev : languageRef.current,
            success: false,
            error: res.error || translateWithLang(prev, 'settings.saveError'),
          };
        }

        if (res.data) {
          setUser({
            ...res.data,
            preferredLanguage: normalizeLanguage(res.data.preferredLanguage || target),
          });
        } else if (user) {
          setUser({
            ...user,
            preferredLanguage: target,
          });
        }

        return { language: target, success: true };
      } catch {
        if (mutationSeqRef.current === seq) {
          applyLanguageLocally(prev, true);
        }
        return {
          language: mutationSeqRef.current === seq ? prev : languageRef.current,
          success: false,
          error: translateWithLang(prev, 'settings.saveError'),
        };
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        if (inFlightRef.current === 0) {
          setIsSavingLanguage(false);
        }
      }
    },
    [applyLanguageLocally, isAuthenticated, setUser, syncPreference, user]
  );

  const t = useCallback(
    (key: TranslationKey | (string & {}), fallback?: string) =>
      translateWithLang(language, key, fallback),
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
