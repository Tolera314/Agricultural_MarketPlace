import { AddressLike, Envelope } from '../types';

/**
 * Unwrap standard `{ success, data }` API envelopes into their inner payload.
 */
export function unwrapResponse<T>(res: Envelope<T> | null | undefined): T | null {
  if (res == null) return null;
  if (typeof res === 'object' && 'data' in res) {
    return (res.data as T | undefined) ?? null;
  }
  return res as T;
}

/**
 * Safely extract an array from either a raw array response or a wrapped object key.
 */
export function extractList<T>(res: unknown, ...keys: string[]): T[] {
  const payload = unwrapResponse<unknown>(res as Envelope<unknown>);
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    for (const key of keys) {
      if (Array.isArray(record[key])) return record[key] as T[];
    }
  }
  return [];
}

/**
 * Extract a clean, user-friendly error message from any thrown value.
 */
export function getErrorMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  if (typeof err === 'string' && err.trim()) return err;
  return fallback;
}

/**
 * Format an address string or structured delivery address object into a readable line.
 */
export function formatAddress(
  a: AddressLike | string | null | undefined,
  fallback = '—'
): string {
  if (!a) return fallback;
  if (typeof a === 'string') return a.trim() || fallback;
  const parts = [
    a.streetAddress || a.street,
    a.subcity,
    a.kebele,
    a.woreda,
    a.zone,
    a.city,
    a.region,
  ].filter((part): part is string => typeof part === 'string' && part.trim().length > 0);
  if (parts.length > 0) return parts.join(', ');
  if (typeof a.address === 'string' && a.address.trim()) return a.address.trim();
  if (typeof a.name === 'string' && a.name.trim()) return a.name.trim();
  return fallback;
}

/**
 * Create a collision-resistant idempotency key for checkout order placement.
 */
export function createIdempotencyKey(prefix = 'mobile'): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return `${prefix}-${cryptoObj.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}
