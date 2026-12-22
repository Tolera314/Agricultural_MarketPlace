import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthContext';
import { authApi } from '../services/authApi';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_CACHE_KEY,
  SUPPORTED_LANGUAGES,
  getLanguageMeta,
  getOrderedLanguages,
  normalizeLanguage,
  t as translateWithLang,
  type LanguageMetadata,
  type SupportedLanguage,
  type TranslationKey,
} from '../lib/i18n';
import { AuthUser } from '../types';
import { getErrorMessage, unwrapResponse } from '../utils/format';

export const LANGUAGE_STORAGE_KEY = LANGUAGE_CACHE_KEY;

export interface LanguageStorageAdapter {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem?: (key: string) => Promise<void>;
}

let storageAdapter: LanguageStorageAdapter = AsyncStorage;

/** Allow tests to swap AsyncStorage cleanly without native bindings. */
export function setLanguageStorage(adapter: LanguageStorageAdapter): void {
  storageAdapter = adapter;
}

export interface LanguageChangeResult {
  language: SupportedLanguage;
  success: boolean;
  error?: string;
}

export type SyncPreferenceFn = (input: {
  preferredLanguage?: SupportedLanguage;
}) => Promise<unknown>;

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

export async function readStoredLanguage(): Promise<SupportedLanguage | null> {
  try {
    const raw = await storageAdapter.getItem(LANGUAGE_STORAGE_KEY);
    if (raw === 'en' || raw === 'am' || raw === 'om') return raw;
    return null;
  } catch {
    return null;
  }
}

export async function writeStoredLanguage(lang: SupportedLanguage): Promise<void> {
  try {
    await storageAdapter.setItem(LANGUAGE_STORAGE_KEY, normalizeLanguage(lang));
  } catch {
    // Best-effort local persistence
  }
}

export async function performMobileLanguageChange(params: {
  next: SupportedLanguage | string;
  previous: SupportedLanguage;
  isAuthenticated: boolean;
  user: AuthUser | null;
  applyLocal: (lang: SupportedLanguage) => void;
  updateUserState: (nextUser: AuthUser) => Promise<void>;
  syncPreference: SyncPreferenceFn;
  isLatestSeq: () => boolean;
}): Promise<LanguageChangeResult> {
  const target = normalizeLanguage(params.next);
  params.applyLocal(target);
  await writeStoredLanguage(target);

  if (!params.isAuthenticated) {
    return { language: target, success: true };
  }

  try {
    const res = await params.syncPreference({ preferredLanguage: target });
    const payload = unwrapResponse<{ user?: AuthUser; preferredLanguage?: SupportedLanguage }>(
      res as never
    );
    if (payload?.user) {
      await params.updateUserState({
        ...payload.user,
        preferredLanguage: normalizeLanguage(payload.user.preferredLanguage || target),
      });
    } else if (params.user) {
      await params.updateUserState({
        ...params.user,
        preferredLanguage: target,
      });
    }
    return { language: target, success: true };
  } catch (err: unknown) {
    if (params.isLatestSeq()) {
      params.applyLocal(params.previous);
      await writeStoredLanguage(params.previous);
    }
    return {
      language: params.isLatestSeq() ? params.previous : target,
      success: false,
      error: getErrorMessage(err, 'Could not save preferences.'),
    };
  }
}

export function LanguageProvider({
  children,
  initialLanguage,
  syncPreference = authApi.updatePreferences,
}: {
  children: React.ReactNode;
  initialLanguage?: SupportedLanguage;
  syncPreference?: SyncPreferenceFn;
}) {
  const { user, isAuthenticated, updateUserState } = useAuth();
  const [language, setLanguageState] = useState<SupportedLanguage>(() =>
    initialLanguage ? normalizeLanguage(initialLanguage) : DEFAULT_LANGUAGE
  );
  const [isHydrated, setIsHydrated] = useState(Boolean(initialLanguage));
  const [isSavingLanguage, setIsSavingLanguage] = useState(false);

  const languageRef = useRef<SupportedLanguage>(language);
  const inFlightRef = useRef<number>(0);
  const mutationSeqRef = useRef<number>(0);
  const userActiveRef = useRef<boolean>(Boolean(user));
  const userEditedBeforeHydrationRef = useRef<boolean>(false);

  const applyLocally = useCallback((next: SupportedLanguage, persist = true) => {
    languageRef.current = next;
    setLanguageState(next);
    if (persist) {
      void writeStoredLanguage(next);
    }
  }, []);

  // Load persisted guest / cached language from AsyncStorage on app start.
  useEffect(() => {
    let active = true;
    readStoredLanguage()
      .then((stored) => {
        if (!active) return;
        if (stored && !userActiveRef.current && !userEditedBeforeHydrationRef.current && inFlightRef.current === 0) {
          applyLocally(stored, false);
        }
      })
      .finally(() => {
        if (active) setIsHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [applyLocally]);

  // Initialize from authenticated account preference and mirror to AsyncStorage for fast restarts.
  useEffect(() => {
    userActiveRef.current = Boolean(user);
    if (user) {
      if (inFlightRef.current === 0) {
        const accountLang = normalizeLanguage(user.preferredLanguage);
        applyLocally(accountLang, true);
      }
    }
  }, [user, applyLocally]);

  const setLanguage = useCallback(
    async (next: SupportedLanguage | string): Promise<LanguageChangeResult> => {
      const prev = languageRef.current;
      const seq = ++mutationSeqRef.current;
      userEditedBeforeHydrationRef.current = true;

      if (isAuthenticated) {
        inFlightRef.current += 1;
        setIsSavingLanguage(true);
      }

      try {
        return await performMobileLanguageChange({
          next,
          previous: prev,
          isAuthenticated,
          user,
          applyLocal: (lang) => {
            languageRef.current = lang;
            setLanguageState(lang);
          },
          updateUserState,
          syncPreference,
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
    [isAuthenticated, syncPreference, updateUserState, user]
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
