/**
 * AgriMarket - Centralized Dynamic API Configuration
 *
 * Priority order:
 *   1. NEXT_PUBLIC_API_URL env var (set in Vercel / Render dashboard)
 *   2. Hardcoded Render backend URL (production fallback — avoids Vercel
 *      swallowing /api/* requests before the Next.js rewrite fires)
 *   3. http://localhost:5000 for local development
 */

const RENDER_BACKEND_URL = 'https://agricultural-marketplace-hthx.onrender.com';

export function resolveApiBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  const cleanEnv = envUrl ? envUrl.split('#')[0].trim().replace(/\/+$/, '') : '';

  // Browser runtime
  if (typeof window !== 'undefined' && window.location?.hostname) {
    const isLocal =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '0.0.0.0';

    if (isLocal) {
      return cleanEnv || 'http://localhost:5000';
    }

    // Hosted: use explicit env var if provided, otherwise fall back to the
    // known Render URL so requests bypass Vercel's /api/* interception.
    if (cleanEnv && !cleanEnv.includes('localhost')) {
      return cleanEnv;
    }
    return RENDER_BACKEND_URL;
  }

  // Server-side / SSR / build-time
  if (cleanEnv && !cleanEnv.includes('localhost')) {
    return cleanEnv;
  }
  if (process.env.NODE_ENV === 'production') {
    return RENDER_BACKEND_URL;
  }
  return cleanEnv || 'http://localhost:5000';
}

const COOKIE_AUTH_PATHS = new Set([
  '/api/auth/register',
  '/api/auth/verify-otp',
  '/api/auth/resend-otp',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/logout-all',
  '/api/auth/refresh',
  '/api/auth/me',
  '/api/auth/google',
  '/api/auth/google/link',
  '/api/auth/password',
]);

/**
 * Resolves auth endpoint URLs: when running on a hosted frontend origin that
 * differs from the backend origin, cookie-issuing auth endpoints route through
 * the same-origin Next.js proxy (`/api/auth/...`) so HttpOnly refresh cookies
 * are stored as first-party cookies and avoid third-party cookie blocking.
 */
export function resolveAuthUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const baseUrl = resolveApiBaseUrl();

  if (typeof window !== 'undefined' && window.location?.hostname) {
    const isLocal =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '0.0.0.0';

    if (!isLocal && COOKIE_AUTH_PATHS.has(cleanPath)) {
      try {
        const currentOrigin =
          window.location.origin ||
          `${window.location.protocol || 'https:'}//${window.location.host || window.location.hostname}`;
        const apiOrigin = baseUrl ? new URL(baseUrl).origin : '';
        if (apiOrigin && apiOrigin !== currentOrigin) {
          return cleanPath;
        }
      } catch {
        // Fallback to direct URL below
      }
    }
  }

  return `${baseUrl}${cleanPath}`;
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
