import { AM_DICTIONARY } from './am';
import { EN_DICTIONARY, type TranslationKey } from './en';
import { OM_DICTIONARY } from './om';

export type SupportedLanguage = 'en' | 'am' | 'om';
export type { TranslationKey } from './en';
export type { TranslationDictionary } from './en';

export interface LanguageMetadata {
  code: SupportedLanguage;
  label: string;
  nativeLabel: string;
  coverage: 'complete' | 'partial';
  notice?: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageMetadata[] = [
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    coverage: 'complete',
  },
  {
    code: 'am',
    label: 'Amharic',
    nativeLabel: 'አማርኛ',
    coverage: 'complete',
  },
  {
    code: 'om',
    label: 'Afaan Oromoo',
    nativeLabel: 'Afaan Oromoo',
    coverage: 'complete',
  },
] as const;

export const DEFAULT_LANGUAGE: SupportedLanguage = 'en';
export const LANGUAGE_CACHE_KEY = 'agrimarket_lang';

const SELECTOR_ORDER: readonly SupportedLanguage[] = ['en', 'om', 'am'];

export function getOrderedLanguages(): LanguageMetadata[] {
  return SELECTOR_ORDER.map(
    (code) => SUPPORTED_LANGUAGES.find((entry) => entry.code === code) || SUPPORTED_LANGUAGES[0]
  );
}

export interface TranslationVars {
  [key: string]: string | number;
}

/**
 * Interpolation variables may be passed either as the third argument
 * (when no fallback string is needed) or as the fourth argument.
 */
export type TranslateFallbackOrVars = string | TranslationVars;

const VAR_PATTERN = /\{(\w+)\}/g;

export function interpolate(template: string, vars?: TranslationVars): string {
  if (!vars) return template;
  return template.replace(VAR_PATTERN, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
  );
}

const DICTIONARIES: Record<SupportedLanguage, Record<TranslationKey, string>> = {
  en: EN_DICTIONARY,
  am: AM_DICTIONARY,
  om: OM_DICTIONARY,
};

export function normalizeLanguage(value?: string | null): SupportedLanguage {
  if (value === 'am' || value === 'om' || value === 'en') return value;
  return DEFAULT_LANGUAGE;
}

export function getLanguageMeta(lang?: string | null): LanguageMetadata {
  const code = normalizeLanguage(lang);
  return SUPPORTED_LANGUAGES.find((entry) => entry.code === code) || SUPPORTED_LANGUAGES[0];
}

export function t(
  lang: SupportedLanguage | string | null | undefined,
  key: TranslationKey | (string & {}),
  fallbackOrVars?: TranslateFallbackOrVars,
  vars?: TranslationVars
): string {
  const code = normalizeLanguage(lang);
  const dict = DICTIONARIES[code];
  const enDict = DICTIONARIES.en;
  const fallback = typeof fallbackOrVars === 'string' ? fallbackOrVars : undefined;
  const template =
    (dict as Record<string, string | undefined>)[key] ??
    (enDict as Record<string, string | undefined>)[key] ??
    fallback ??
    String(key);
  const resolvedVars = vars ?? (typeof fallbackOrVars === 'object' ? fallbackOrVars : undefined);
  return interpolate(template, resolvedVars);
}

export function readCachedLanguage(): SupportedLanguage {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_CACHE_KEY));
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function writeCachedLanguage(lang: SupportedLanguage): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANGUAGE_CACHE_KEY, normalizeLanguage(lang));
  } catch {
    // Optional UX cache only; backend UserProfile remains source of truth.
  }
}
