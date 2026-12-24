import { Platform } from 'react-native';
import { ApiError } from '../types';

const DEFAULT_BASE_URL =
  Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000';

const DEFAULT_TIMEOUT_MS = 20_000;
const GET_RETRY_DELAYS_MS = [350, 900];

function isLoopbackHttp(url: string): boolean {
  return /^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?(\/|$)/i.test(url);
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

/**
 * Resolve and validate the single shared backend origin (shared with frontend).
 * In release builds, EXPO_PUBLIC_API_URL must be explicitly provided with HTTPS (no hardcoded production domain fallback).
 */
export function resolveApiBaseUrl(rawUrl?: string, isDevMode?: boolean): string {
  const dev =
    isDevMode ??
    (typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production');
  const trimmed = rawUrl?.trim();
  const candidate = (trimmed || (dev ? DEFAULT_BASE_URL : '')).replace(/\/+$/, '');
  if (!candidate) {
    throw new Error('EXPO_PUBLIC_API_URL must be configured in production builds.');
  }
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
let onMaintenanceMode: ((message: string) => void) | null = null;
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
export function setMaintenanceModeHandler(fn: ((message: string) => void) | null) {
  onMaintenanceMode = fn;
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
  retryAfterSeconds?: number;
  constructor(err: ApiError & { email?: string; linkCredential?: string }) {
    super(err.message || 'Something went wrong. Please try again.');
    this.name = 'ApiClientError';
    this.status = err.status ?? 0;
    this.code = err.code;
    this.field = err.field;
    this.email = err.email;
    this.linkCredential = err.linkCredential;
    this.retryAfterSeconds = err.retryAfterSeconds;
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

function normalizeError(status: number, body: unknown, retryAfterHeader?: string | null): ApiClientError {
  const rec = asRecord(body) as ErrorEnvelope | null;
  const err = rec?.error;
  const message =
    (typeof err === 'string' ? err : err?.message) ||
    (typeof rec?.message === 'string' ? rec.message : '') ||
    `Request failed (${status})`;

  const explicitCode = typeof err === 'object' && err !== null ? err.code : undefined;
  const code = rec?.requiresLinkVerification
    ? 'REQUIRES_LINK_VERIFICATION'
    : explicitCode ||
      (status === 429 ? 'RATE_LIMITED' : status === 409 ? 'CONFLICT' : undefined);

  const parsedRetry = retryAfterHeader ? Number(retryAfterHeader) : Number.NaN;
  const retryAfterSeconds = Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : undefined;

  return new ApiClientError({
    message,
    field: typeof err === 'object' && err !== null ? err.field : undefined,
    code,
    email: typeof rec?.email === 'string' ? rec.email : undefined,
    linkCredential: typeof rec?.linkCredential === 'string' ? rec.linkCredential : undefined,
    status,
    retryAfterSeconds,
  });
}

async function rawFetch(
  path: string,
  options: RequestInit = {},
  token?: string | null,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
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

  const controller = new AbortController();
  let timedOut = false;
  const externalSignal = options.signal;

  if (externalSignal?.aborted) {
    const abortErr = new Error('Request aborted');
    abortErr.name = 'AbortError';
    throw abortErr;
  }

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener?.('abort', onExternalAbort, { once: true });

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (isAbortError(err)) {
      if (timedOut) {
        throw new ApiClientError({
          message: 'Request timed out. Please check your connection and try again.',
          status: 408,
          code: 'TIMEOUT',
        });
      }
      throw err;
    }
    throw new ApiClientError({
      message: 'Network unavailable. Please check your internet connection.',
      status: 0,
      code: 'NETWORK_ERROR',
    });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener?.('abort', onExternalAbort);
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

export interface ApiFetchOptions {
  auth?: boolean;
  retry?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  getRetryCount?: number;
  retryDelayMs?: number;
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error('Request aborted');
      abortErr.name = 'AbortError';
      reject(abortErr);
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

function shouldRetryIdempotentGet(status: number, code?: string): boolean {
  if (code === 'MAINTENANCE_MODE') return false;
  return status === 0 || status === 408 || status === 502 || status === 503 || status === 504;
}

/** Authenticated API call with automatic 401 -> refresh -> retry, timeouts, and safe GET retries. */
export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
  opts: ApiFetchOptions = {},
  getAttempt = 0
): Promise<T> {
  const {
    auth = true,
    retry = true,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
    getRetryCount,
    retryDelayMs,
  } = opts;
  const method = (options.method || 'GET').toUpperCase();
  const maxGetRetries = method === 'GET' ? (getRetryCount ?? GET_RETRY_DELAYS_MS.length) : 0;
  const mergedOptions: RequestInit = signal && !options.signal ? { ...options, signal } : options;

  let res: Response;
  try {
    res = await rawFetch(path, mergedOptions, auth ? accessToken : null, timeoutMs);
  } catch (err: unknown) {
    if (isAbortError(err)) throw err;
    if (method === 'GET' && getAttempt < maxGetRetries && err instanceof ApiClientError && shouldRetryIdempotentGet(err.status, err.code)) {
      const baseDelay = retryDelayMs ?? GET_RETRY_DELAYS_MS[Math.min(getAttempt, GET_RETRY_DELAYS_MS.length - 1)];
      const jitter = retryDelayMs === 0 ? 0 : Math.floor(Math.random() * 120);
      await waitWithSignal(baseDelay + jitter, mergedOptions.signal ?? undefined);
      return apiFetch<T>(path, options, opts, getAttempt + 1);
    }
    throw err;
  }

  if (res.status === 401 && auth && retry) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      return apiFetch<T>(path, options, { ...opts, retry: false }, getAttempt);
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
    const apiErr = normalizeError(res.status, body, res.headers?.get?.('Retry-After'));
    if (apiErr.status === 503 && apiErr.code === 'MAINTENANCE_MODE') {
      onMaintenanceMode?.(apiErr.message);
      throw apiErr;
    }
    if (method === 'GET' && getAttempt < maxGetRetries && shouldRetryIdempotentGet(apiErr.status, apiErr.code)) {
      const baseDelay = retryDelayMs ?? GET_RETRY_DELAYS_MS[Math.min(getAttempt, GET_RETRY_DELAYS_MS.length - 1)];
      const jitter = retryDelayMs === 0 ? 0 : Math.floor(Math.random() * 120);
      await waitWithSignal(baseDelay + jitter, mergedOptions.signal ?? undefined);
      return apiFetch<T>(path, options, opts, getAttempt + 1);
    }
    throw apiErr;
  }
  const bodyRecord = asRecord(body);
  if (bodyRecord && 'success' in bodyRecord && bodyRecord.success === false) {
    throw normalizeError(res.status, body, res.headers?.get?.('Retry-After'));
  }
  return body as T;
}

export { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY };
