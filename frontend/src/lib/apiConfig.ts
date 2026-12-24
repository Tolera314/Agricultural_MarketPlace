/**
 * AgriMarket - Centralized Dynamic API Configuration
 *
 * Sourced dynamically from NEXT_PUBLIC_API_URL in .env.
 * Removes hardcoded third-party backend origins from client bundles: hosted
 * browsers use explicit NEXT_PUBLIC_API_URL or fall back cleanly to same-origin
 * Next.js /api proxy routes when unset.
 */

export function resolveApiBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  const cleanEnv = envUrl ? envUrl.split('#')[0].trim().replace(/\/+$/, '') : '';

  // 1. Browser runtime: detect if running on localhost or hosted domain
  if (typeof window !== 'undefined' && window.location?.hostname) {
    const isLocal =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '0.0.0.0';

    if (isLocal) {
      return cleanEnv || 'http://localhost:5000';
    }

    if (cleanEnv && !cleanEnv.includes('localhost') && !cleanEnv.includes('127.0.0.1')) {
      return cleanEnv;
    }

    // Hosted origin without explicit NEXT_PUBLIC_API_URL uses relative `/api/*` rewrite
    return '';
  }

  // 2. Server-side / SSR / Build-time
  if (cleanEnv && !cleanEnv.includes('localhost') && !cleanEnv.includes('127.0.0.1')) {
    return cleanEnv;
  }

  if (process.env.NODE_ENV === 'production') {
    return '';
  }

  return cleanEnv || 'http://localhost:5000';
}

/** Dynamic getter function */
export const getApiBaseUrl = (): string => resolveApiBaseUrl();

/**
 * Dynamic string proxy: when interpolated in `${API_BASE_URL}`,
 * JavaScript invokes `.toString()` dynamically at fetch execution time.
 */
export const API_BASE_URL = {
  toString: () => resolveApiBaseUrl(),
  valueOf: () => resolveApiBaseUrl(),
} as unknown as string;

export default API_BASE_URL;

