import { Platform } from 'react-native';
import { ApiError } from '../types';

export const DEFAULT_PRODUCTION_API_URL = 'https://agricultural-marketplace-hthx.onrender.com';

const DEFAULT_BASE_URL =
  Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000';

const DEFAULT_TIMEOUT_MS = 20_000;

function isLoopbackHttp(url: string): boolean {
  return /^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?(\/|$)/i.test(url);
}

/**
 * Resolve and validate the single shared backend origin (shared with frontend).
 * In release builds, defaults to the hosted production HTTPS backend and rejects cleartext remote URLs.
 */
export function resolveApiBaseUrl(rawUrl?: string, isDevMode?: boolean): string {
  const dev =
    isDevMode ??
    (typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production');
  const trimmed = rawUrl?.trim();
  const candidate = (trimmed || (dev ? DEFAULT_BASE_URL : DEFAULT_PRODUCTION_API_URL)).replace(/\/+$/, '');
  if (!dev && candidate.startsWith('http://') && !isLoopbackHttp(candidate)) {
    throw new Error('Production API URL must use HTTPS.');
  }
  return candidate;
}

export const API_BASE_URL = resolveApiBaseUrl(process.env.EXPO_PUBLIC_API_URL);

const ACCESS_TOKEN_KEY = 'agrimarket_access_token';
const REFRESH_TOKEN_KEY = 'agrimarket_refresh_token';

let accessToken: string | null = null;
let refreshToken: string | null = null;
let onSessionExpired: (() => void) | null = null;
let onTokensRefreshed:
  | ((tokens: { accessToken: string; refreshToken?: string | null }) => Promise<void> | void)
  | null = null;
let refreshPromise: Promise<boolean> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}
export function setRefreshToken(token: string | null) {
  refreshToken = token;
}
export function getAccessToken(): string | null {
  return accessToken;
}
export function getRefreshToken(): string | null {
  return refreshToken;
}
export function setSessionExpiredHandler(fn: (() => void) | null) {
  onSessionExpired = fn;
}
export function setTokensRefreshedHandler(
  fn: ((tokens: { accessToken: string; refreshToken?: string | null }) => Promise<void> | void) | null
) {
  onTokensRefreshed = fn;
}

export class ApiClientError extends Error {
  status: number;
  code?: string;
  field?: string;
  email?: string;
  linkCredential?: string;
  constructor(err: ApiError & { email?: string; linkCredential?: string }) {
    super(err.message || 'Something went wrong. Please try again.');
    this.name = 'ApiClientError';
    this.status = err.status ?? 0;
    this.code = err.code;
    this.field = err.field;
    this.email = err.email;
    this.linkCredential = err.linkCredential;
  }
}

interface ErrorEnvelope {
  error?: string | { message?: string; field?: string; code?: string };
  message?: string;
  requiresLinkVerification?: boolean;
  email?: string;
  linkCredential?: string;
}

interface RefreshEnvelope {
  data?: { accessToken?: string; token?: string; refreshToken?: string };
  accessToken?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function normalizeError(status: number, body: unknown): ApiClientError {
  const rec = asRecord(body) as ErrorEnvelope | null;
  const err = rec?.error;
  const message =
    (typeof err === 'string' ? err : err?.message) ||
    (typeof rec?.message === 'string' ? rec.message : '') ||
    `Request failed (${status})`;

  const code = rec?.requiresLinkVerification
    ? 'REQUIRES_LINK_VERIFICATION'
    : typeof err === 'object' && err !== null
    ? err.code
    : undefined;

  return new ApiClientError({
    message,
    field: typeof err === 'object' && err !== null ? err.field : undefined,
    code,
    email: typeof rec?.email === 'string' ? rec.email : undefined,
    linkCredential: typeof rec?.linkCredential === 'string' ? rec.linkCredential : undefined,
    status,
  });
}

async function rawFetch(path: string, options: RequestInit = {}, token?: string | null): Promise<Response> {
  const extraHeaders = (options.headers as Record<string, string> | undefined) ?? {};
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Client-Platform': 'mobile',
    ...(options.body && !(options.body instanceof FormData)
      ? { 'Content-Type': 'application/json' }
      : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extraHeaders,
  };

  if (options.signal) {
    return fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError({
        message: 'Request timed out. Please check your connection and try again.',
        status: 408,
        code: 'TIMEOUT',
      });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function tryRefresh(): Promise<boolean> {
  if (!refreshToken) return false;
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await rawFetch('/api/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refreshToken }),
        });
        const body = (await res.json().catch(() => null)) as RefreshEnvelope | null;
        const newAccess = body?.data?.accessToken || body?.data?.token || body?.accessToken;
        const newRefresh = body?.data?.refreshToken;
        if (res.ok && newAccess) {
          accessToken = newAccess;
          if (newRefresh) refreshToken = newRefresh;
          await onTokensRefreshed?.({
            accessToken: newAccess,
            refreshToken: newRefresh ?? refreshToken,
          });
          return true;
        }
        return false;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

/** Force a single-flight token refresh for WebSocket/background reconnect flows. */
export function refreshSessionTokens(): Promise<boolean> {
  return tryRefresh();
}

/**
 * Append a React Native file asset to FormData without unsafe casts across services.
 */
export function appendUploadFile(
  form: FormData,
  field: string,
  file: { uri: string; name: string; type: string }
): void {
  // React Native's FormData polyfill expects `{ uri, name, type }` rather than a DOM Blob.
  form.append(field, file as unknown as Blob);
}

/** Authenticated API call with automatic 401 -> refresh -> retry and request timeout. */
export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
  opts: { auth?: boolean; retry?: boolean } = {}
): Promise<T> {
  const { auth = true, retry = true } = opts;
  const res = await rawFetch(path, options, auth ? accessToken : null);

  if (res.status === 401 && auth && retry) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      return apiFetch<T>(path, options, { auth, retry: false });
    }
    accessToken = null;
    refreshToken = null;
    onSessionExpired?.();
    throw new ApiClientError({
      message: 'Your session has expired. Please sign in again.',
      status: 401,
      code: 'SESSION_EXPIRED',
    });
  }

  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }

  if (!res.ok) {
    throw normalizeError(res.status, body);
  }
  const bodyRecord = asRecord(body);
  if (bodyRecord && 'success' in bodyRecord && bodyRecord.success === false) {
    throw normalizeError(res.status, body);
  }
  return body as T;
}

export { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY };
