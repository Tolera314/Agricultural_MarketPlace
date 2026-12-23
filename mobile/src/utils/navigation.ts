import type { Href } from 'expo-router';

const DEFAULT_ALLOWED_PREFIXES = [
  '/(buyer)/',
  '/(farmer)/',
  '/(driver)/',
  '/(onboarding)/',
  '/shared/',
] as const;

/**
 * Validate and sanitize internal deep-link / post-auth redirect targets.
 * Blocks protocol-relative (`//`), external schemes (`http:`, `javascript:`),
 * encoded control characters, and traversal segments (`..`).
 */
export function sanitizeInternalRedirect(
  raw?: string | string[] | null,
  allowedPrefixes: readonly string[] = DEFAULT_ALLOWED_PREFIXES
): Href | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (trimmed.includes('://') || /[\u0000-\u001F\s\\]/.test(trimmed)) return null;

  const pathOnly = trimmed.split('?')[0].split('#')[0];
  if (pathOnly.includes('..')) return null;

  const isAllowed = allowedPrefixes.some((prefix) => pathOnly.startsWith(prefix));
  if (!isAllowed) return null;

  return trimmed as Href;
}

/**
 * Validate a Chapa transaction reference received via deep-link callback.
 */
export function isValidChapaTxRef(raw?: string | string[] | null): raw is string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' && /^[A-Za-z0-9_-]{4,120}$/.test(value.trim());
}
