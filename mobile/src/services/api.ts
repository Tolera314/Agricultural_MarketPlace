import { Platform } from 'react-native';
import { ApiError } from '../types';

/**
 * Configurable API base URL.
 * - Set EXPO_PUBLIC_API_URL in a .env file or EAS secrets for production.
 * - Android emulator reaches the host machine via 10.0.2.2.
 * - Physical devices must use the machine's LAN IP or the deployed URL.
 */
const DEFAULT_BASE_URL =
  Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000';

export const API_BASE_URL =
  (process.env.EXPO_PUBLIC_API_URL || DEFAULT_BASE_URL).replace(/\/$/, '');

const ACCESS_TOKEN_KEY = 'agrimarket_access_token';
const REFRESH_TOKEN_KEY = 'agrimarket_refresh_token';

let accessToken: string | null = null;
let refreshToken: string | null = null;
let onSessionExpired: (() => void) | null = null;
let refreshPromise: Promise<boolean> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}
export function setRefreshToken(token: string | null) {
  refreshToken = token;
}
export function getAccessToken() {
  return accessToken;
}
export function getRefreshToken() {
  return refreshToken;
}
export function setSessionExpiredHandler(fn: (() => void) | null) {
  onSessionExpired = fn;
}

export class ApiClientError extends Error {
  status: number;
  code?: string;
  field?: string;
  constructor(err: ApiError) {
    super(err.message || 'Something went wrong. Please try again.');
    this.name = 'ApiClientError';
    this.status = err.status ?? 0;
    this.code = err.code;
    this.field = err.field;
  }
}

function normalizeError(status: number, body: any): ApiClientError {
  const err = body?.error;
  return new ApiClientError({
    message:
      (typeof err === 'string' ? err : err?.message) ||
      body?.message ||
      `Request failed (${status})`,
    field: typeof err === 'object' ? err?.field : undefined,
    code: typeof err === 'object' ? err?.code : undefined,
    status,
  });
}

async function rawFetch(path: string, options: RequestInit = {}, token?: string | null) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.body && !(options.body instanceof FormData)
      ? { 'Content-Type': 'application/json' }
      : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string>),
  };
  return fetch(`${API_BASE_URL}${path}`, { ...options, headers });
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
        const body = await res.json().catch(() => null);
        const newAccess = body?.data?.accessToken || body?.data?.token || body?.accessToken;
        const newRefresh = body?.data?.refreshToken;
        if (res.ok && newAccess) {
          accessToken = newAccess;
          if (newRefresh) refreshToken = newRefresh;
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

/** Authenticated API call with automatic 401 → refresh → retry. */
export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {},
  opts: { auth?: boolean; retry?: boolean } = {}
): Promise<T> {
  const { auth = true, retry = true } = opts;
  const res = await rawFetch(
    path,
    options,
    auth ? accessToken : null
  );

  if (res.status === 401 && auth && retry) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      return apiFetch<T>(path, options, { auth, retry: false });
    }
    accessToken = null;
    onSessionExpired?.();
    throw new ApiClientError({ message: 'Your session has expired. Please sign in again.', status: 401 });
  }

  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }

  if (!res.ok) {
    throw normalizeError(res.status, body);
  }
  if (body && typeof body === 'object' && 'success' in body && body.success === false) {
    throw normalizeError(res.status, body);
  }
  return body as T;
}

export { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY };
