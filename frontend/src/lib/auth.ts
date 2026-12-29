'use client';

export type UserRole = 'BUYER' | 'FARMER' | 'DELIVERY_WORKER' | 'ADMIN' | 'SUPERADMIN';

export interface AuthUser {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  role: UserRole;
  isVerified: boolean;
  verificationStatus?: string;
  onboardingStatus?: string;
  avatarUrl?: string | null;
  preferredLanguage?: 'en' | 'am' | 'om';
  orderSmsUpdates?: boolean;
  createdAt?: string;
}

export interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
}

import { API_BASE_URL, resolveAuthUrl } from './apiConfig';

const API_URL = API_BASE_URL;
const USER_CACHE_KEY = 'agrimarket_user_profile';
const REMEMBER_PREF_KEY = 'agrimarket_remember';

// IN-MEMORY SECURITY: Tokens are NEVER saved in localStorage or sessionStorage
let memoryAccessToken: string | null = null;
let memoryUser: AuthUser | null = null;
let authInitialized = false;
let sessionEpoch = 0;
let refreshPromise: Promise<string | null> | null = null;
let restorePromise: Promise<AuthUser | null> | null = null;
let silentRefreshTimer: any = null;

const stateListeners = new Set<(state: AuthState) => void>();

export function isAuthInitializing(): boolean {
  return !authInitialized;
}

function parseJwtExpiryMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || typeof atob !== 'function') return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function getRememberPreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(REMEMBER_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

function writeClientSessionCookie(active: boolean, rememberMe?: boolean) {
  if (typeof document === 'undefined') return;
  const isSecure = typeof window !== 'undefined' && window.location.protocol === 'https:';
  if (!active) {
    document.cookie = `agrimarket_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax; ${isSecure ? 'Secure;' : ''}`;
    return;
  }

  let persistent = getRememberPreference();
  if (rememberMe !== undefined) {
    persistent = Boolean(rememberMe);
    try {
      localStorage.setItem(REMEMBER_PREF_KEY, persistent ? '1' : '0');
    } catch {
      // ignore storage failure
    }
  }
  const maxAgeDirective = persistent ? ' max-age=2592000;' : '';
  document.cookie = `agrimarket_session=1; path=/;${maxAgeDirective} SameSite=Lax; ${isSecure ? 'Secure;' : ''}`;
}

export function clearClientSessionState() {
  sessionEpoch += 1;
  memoryAccessToken = null;
  memoryUser = null;
  authInitialized = true;
  if (silentRefreshTimer) {
    clearTimeout(silentRefreshTimer);
    silentRefreshTimer = null;
  }
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(USER_CACHE_KEY);
      localStorage.removeItem(REMEMBER_PREF_KEY);
      localStorage.removeItem('agrimarket_token');
      localStorage.removeItem('agrimarket_user');
      localStorage.removeItem('agrimarket_courier_offline_queue_v1');
      localStorage.removeItem('agrimarket_gps_offline_queue_v1');
      window.sessionStorage?.removeItem('agrimarket_auto_geo_v1');
    } catch {
      // ignore storage failure
    }
    writeClientSessionCookie(false);
  }
  notifyListeners(false);
}

/**
 * Validates internal relative redirect paths to prevent open redirects and auth bounce paths.
 */
export function sanitizeRedirectPath(rawRedirect?: string | null): string | null {
  if (!rawRedirect || typeof rawRedirect !== 'string') return null;
  const trimmed = rawRedirect.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\') || trimmed.includes('://')) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('/login') ||
    lower.startsWith('/signup') ||
    lower.startsWith('/verify-otp') ||
    lower.startsWith('/auth/')
  ) {
    return null;
  }
  return trimmed;
}

export function getRoleDashboardHome(role?: string | null): string {
  if (role === 'SUPERADMIN') return '/dashboard/superadmin';
  if (role === 'ADMIN') return '/dashboard/admin';
  if (role === 'FARMER') return '/dashboard/farmer';
  if (role === 'DELIVERY_WORKER') return '/dashboard/worker';
  return '/dashboard/buyer';
}

export function isRedirectCompatibleWithRole(path: string, role?: string | null): boolean {
  if (path === '/dashboard' || path.startsWith('/dashboard?')) return false;
  if (path.startsWith('/dashboard/superadmin')) return role === 'SUPERADMIN';
  if (path.startsWith('/dashboard/admin')) return role === 'ADMIN' || role === 'SUPERADMIN';
  if (path.startsWith('/dashboard/farmer')) return role === 'FARMER' || role === 'ADMIN' || role === 'SUPERADMIN';
  if (path.startsWith('/dashboard/worker')) return role === 'DELIVERY_WORKER' || role === 'ADMIN' || role === 'SUPERADMIN';
  if (path.startsWith('/dashboard/buyer')) return role === 'BUYER' || role === 'ADMIN' || role === 'SUPERADMIN';
  return true;
}

/**
 * Single authoritative post-auth dashboard destination resolver across Login, Google OAuth, OTP, and Dashboard guards.
 */
export function getDashboardRouteForUser(
  user: Pick<AuthUser, 'role' | 'onboardingStatus'> | null | undefined,
  safeRedirect?: string | null
): string {
  const cleanRedirect = sanitizeRedirectPath(safeRedirect);
  if (!user) return '/login';

  const status = user.onboardingStatus;
  if (status === 'PENDING_ROLE') {
    return cleanRedirect
      ? `/onboarding/select-role?redirect=${encodeURIComponent(cleanRedirect)}`
      : '/onboarding/select-role';
  }

  if (status === 'IN_PROGRESS') {
    if (user.role === 'FARMER') return '/onboarding/farmer';
    if (user.role === 'DELIVERY_WORKER') return '/onboarding/worker';
    return cleanRedirect
      ? `/onboarding/select-role?redirect=${encodeURIComponent(cleanRedirect)}`
      : '/onboarding/select-role';
  }

  if (cleanRedirect && isRedirectCompatibleWithRole(cleanRedirect, user.role)) {
    return cleanRedirect;
  }

  return getRoleDashboardHome(user.role);
}

function notifyListeners(isLoading = false) {
  const state: AuthState = {
    user: memoryUser,
    accessToken: memoryAccessToken,
    isLoading,
    isAuthenticated: Boolean(memoryAccessToken && memoryUser),
  };
  stateListeners.forEach((listener) => {
    try {
      listener(state);
    } catch (err) {
      console.error('Auth state listener error:', err);
    }
  });
}

/**
 * Access token getter for API clients (In-Memory only)
 */
export function getAccessToken(): string | null {
  return memoryAccessToken;
}

/**
 * Current user getter
 */
export function getCurrentUser(): AuthUser | null {
  return memoryUser;
}

/**
 * Update in-memory access token and schedule proactive auto-refresh before JWT expiration
 */
export function setAccessToken(
  token: string | null,
  expiresInSeconds = 15 * 60,
  options?: { rememberMe?: boolean; silent?: boolean }
) {
  if (token) {
    sessionEpoch += 1;
  }
  memoryAccessToken = token;
  if (token) {
    authInitialized = true;
  }

  if (silentRefreshTimer) {
    clearTimeout(silentRefreshTimer);
    silentRefreshTimer = null;
  }

  if (token) {
    const expMs = parseJwtExpiryMs(token);
    const remainingSec = expMs ? Math.max(0, Math.floor((expMs - Date.now()) / 1000)) : expiresInSeconds;
    // Schedule silent refresh 1 minute before actual JWT exp claim (floor 15s to prevent tight loops)
    const delayMs = Math.max(15 * 1000, (remainingSec - 60) * 1000);
    silentRefreshTimer = setTimeout(() => {
      refreshSession().catch(() => {
        // Handled cleanly inside refreshSession
      });
    }, delayMs);

    writeClientSessionCookie(true, options?.rememberMe);
  }

  if (!options?.silent) {
    notifyListeners(isAuthInitializing());
  }
}

/**
 * Store non-sensitive user profile for instant UI display
 */
export function setCurrentUser(user: AuthUser | null, options?: { rememberMe?: boolean; silent?: boolean }) {
  if (user) {
    sessionEpoch += 1;
  }
  memoryUser = user;
  if (user) {
    authInitialized = true;
  }
  if (typeof window !== 'undefined') {
    try {
      if (user) {
        // Minimize cached PII in localStorage (no raw email/phone persisted across restarts)
        const minimalDisplayCache = {
          id: user.id,
          fullName: user.fullName,
          role: user.role,
          onboardingStatus: user.onboardingStatus,
          verificationStatus: user.verificationStatus,
          isVerified: user.isVerified,
          avatarUrl: user.avatarUrl ?? null,
          preferredLanguage: user.preferredLanguage,
          orderSmsUpdates: user.orderSmsUpdates,
          cachedAt: Date.now(),
        };
        localStorage.setItem(USER_CACHE_KEY, JSON.stringify(minimalDisplayCache));
        writeClientSessionCookie(true, options?.rememberMe);
      } else {
        localStorage.removeItem(USER_CACHE_KEY);
        localStorage.removeItem(REMEMBER_PREF_KEY);
        localStorage.removeItem('agrimarket_token');
        localStorage.removeItem('agrimarket_user');
        localStorage.removeItem('agrimarket_courier_offline_queue_v1');
        localStorage.removeItem('agrimarket_gps_offline_queue_v1');
        window.sessionStorage?.removeItem('agrimarket_auto_geo_v1');
        writeClientSessionCookie(false);
      }
    } catch {
      // Storage might fail in sandboxed or private mode
    }
  }
  if (!options?.silent) {
    notifyListeners(isAuthInitializing());
  }
}

const PROFILE_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

/**
 * Load non-sensitive cached user profile for initial UI hydration (enforces 12h TTL)
 */
export function getCachedUserProfile(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY) || localStorage.getItem('agrimarket_user');
    if (raw) {
      const parsed = JSON.parse(raw) as AuthUser & { cachedAt?: number };
      if (typeof parsed.cachedAt === 'number' && Date.now() - parsed.cachedAt > PROFILE_CACHE_TTL_MS) {
        localStorage.removeItem(USER_CACHE_KEY);
        localStorage.removeItem('agrimarket_user');
        return null;
      }
      return parsed;
    }
  } catch {
    // Graceful fallback
  }
  return null;
}

/**
 * Subscribe to auth state changes
 */
export function subscribeToAuth(callback: (state: AuthState) => void): () => void {
  stateListeners.add(callback);
  callback({
    user: memoryUser,
    accessToken: memoryAccessToken,
    isLoading: isAuthInitializing(),
    isAuthenticated: Boolean(memoryAccessToken && memoryUser),
  });
  return () => {
    stateListeners.delete(callback);
  };
}

/**
 * Perform silent refresh using HttpOnly cookie `agrimarket_refresh`
 */
export async function refreshSession(): Promise<string | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  // Deduplicate concurrent refresh calls
  if (refreshPromise) {
    return refreshPromise;
  }

  const startEpoch = sessionEpoch;

  refreshPromise = (async () => {
    try {
      const res = await fetch(resolveAuthUrl('/api/auth/refresh'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include', // Includes HttpOnly refresh cookie
      });

      // If a newer login/OTP/token update occurred while refresh was in flight,
      // do not let this stale refresh overwrite or clear the newer session.
      if (sessionEpoch !== startEpoch) {
        return memoryAccessToken;
      }

      if (!res.ok) {
        // Only invalidate local session state on definitive auth rejection (401/403),
        // never on transient 429 rate-limit or 5xx outages.
        if (res.status === 401 || res.status === 403) {
          clearClientSessionState();
        }
        return null;
      }

      const json = await res.json();
      const accessToken = json.data?.accessToken || json.data?.token;
      const user = json.data?.user;
      const rememberMe = typeof json.data?.rememberMe === 'boolean' ? json.data.rememberMe : undefined;

      if (sessionEpoch !== startEpoch) {
        return memoryAccessToken || accessToken || null;
      }

      if (user) {
        setCurrentUser(user, { rememberMe, silent: true });
      }
      if (accessToken) {
        setAccessToken(accessToken, 15 * 60, { rememberMe, silent: true });
      }
      authInitialized = true;
      notifyListeners(false);

      return accessToken || null;
    } catch {
      return sessionEpoch !== startEpoch ? memoryAccessToken : null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

function hasBrowserSessionHint(): boolean {
  return (
    typeof document !== 'undefined' &&
    (document.cookie.includes('agrimarket_session=1') || document.cookie.includes('accessToken='))
  );
}

/**
 * Restore user session on app load / page reload
 */
export async function restoreSession(): Promise<AuthUser | null> {
  if (memoryAccessToken && memoryUser) {
    authInitialized = true;
    notifyListeners(false);
    return memoryUser;
  }

  if (restorePromise) {
    return restorePromise;
  }

  restorePromise = (async () => {
    notifyListeners(true);

    // Initialize from cached user profile only if a session indicator exists
    const hasCookieHint = hasBrowserSessionHint();
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
    const isProtectedRoute = currentPath.startsWith('/dashboard') || currentPath.startsWith('/onboarding');

    if (!hasCookieHint && !getRememberPreference() && !isProtectedRoute) {
      // Stale localStorage profile with no session cookie on a public page: clean up without firing 401 /refresh
      clearClientSessionState();
      return null;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (hasCookieHint && !memoryUser) {
        const cached = getCachedUserProfile();
        if (cached) memoryUser = cached;
      }
      authInitialized = true;
      notifyListeners(false);
      return null;
    }

    if (!memoryUser) {
      const cached = getCachedUserProfile();
      if (cached) {
        memoryUser = cached;
      }
    }

    const startEpoch = sessionEpoch;
    try {
      const token = await refreshSession();
      if (sessionEpoch !== startEpoch && memoryAccessToken && memoryUser) {
        authInitialized = true;
        notifyListeners(false);
        return memoryUser;
      }
      if (!token) {
        authInitialized = true;
        notifyListeners(false);
        return null;
      }

      // Refresh authoritative profile claims from /api/auth/me
      try {
        const meRes = await fetch(resolveAuthUrl('/api/auth/me'), {
          headers: { Authorization: `Bearer ${token}` },
          credentials: 'include',
        });
        if (sessionEpoch !== startEpoch && memoryAccessToken && memoryUser) {
          authInitialized = true;
          notifyListeners(false);
          return memoryUser;
        }
        if (meRes.ok) {
          const meData = await meRes.json();
          if (meData.data?.user) {
            setCurrentUser(meData.data.user, { silent: true });
          }
        } else if (meRes.status === 401 || meRes.status === 403) {
          clearClientSessionState();
          return null;
        }
      } catch {
        // Keep refreshed user if /me network glitches
      }

      authInitialized = true;
      notifyListeners(false);
      return memoryUser;
    } catch {
      authInitialized = true;
      notifyListeners(false);
      return null;
    } finally {
      restorePromise = null;
    }
  })();

  return restorePromise;
}

/**
 * Authenticated Fetch wrapper with proactive refresh, Bearer injection, and 401 single silent retry
 */
export async function authFetch(path: string, options: RequestInit = {}): Promise<Response> {
  let token = getAccessToken();

  if (!token && hasBrowserSessionHint()) {
    token = await refreshSession();
  }

  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const requestUrl = path.startsWith('/api/auth/') ? resolveAuthUrl(path) : `${API_URL}${path}`;

  let res = await fetch(requestUrl, {
    ...options,
    headers,
    credentials: 'include',
  });

  // If 401 Unauthorized, attempt a single silent refresh
  if (res.status === 401) {
    const newToken = await refreshSession();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);
      res = await fetch(requestUrl, {
        ...options,
        headers,
        credentials: 'include',
      });
    }
  }

  return res;
}

/**
 * Sign In
 */
export async function loginWithCredentials(
  identifier: string,
  password: string,
  rememberMe = false
): Promise<{ success: boolean; user?: AuthUser; error?: string; field?: string }> {
  try {
    const res = await fetch(resolveAuthUrl('/api/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        identifier: identifier.trim(),
        password,
        rememberMe,
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      return {
        success: false,
        error: data.error?.message || 'Invalid credentials.',
        field: data.error?.field,
      };
    }

    const { accessToken, token, user } = data.data || {};
    const effectiveToken = accessToken || token;

    if (user) {
      setCurrentUser(user, { rememberMe, silent: true });
    }
    if (effectiveToken) {
      setAccessToken(effectiveToken, 15 * 60, { rememberMe, silent: true });
    }
    authInitialized = true;
    notifyListeners(false);

    return { success: true, user };
  } catch {
    return {
      success: false,
      error: 'Could not connect to the server. Please check your internet connection.',
    };
  }
}

/**
 * Sign Out (revokes refresh token and clears memory)
 */
export async function logout(): Promise<void> {
  try {
    await fetch(resolveAuthUrl('/api/auth/logout'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
    });
  } catch {
    // Proceed with client cleanup regardless
  } finally {
    clearClientSessionState();
    if (typeof window !== 'undefined') {
      window.location.href = '/login';
    }
  }
}

/**
 * Sign Out All Devices (global session revocation)
 */
export async function logoutAll(): Promise<void> {
  try {
    await authFetch('/api/auth/logout-all', { method: 'POST' });
  } catch {
    // Proceed
  } finally {
    clearClientSessionState();
    if (typeof window !== 'undefined') {
      window.location.href = '/login';
    }
  }
}

/**
 * Password Policy Validation matching backend
 */
export function validatePasswordStrength(password: string): {
  valid: boolean;
  score: number;
  label: string;
  color: string;
  requirements: { length: boolean; uppercase: boolean; number: boolean; symbol: boolean };
} {
  const requirements = {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    number: /[0-9]/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };

  const metCount = Object.values(requirements).filter(Boolean).length;
  let score = 0;
  let label = 'Very Weak';
  let color = 'bg-rose-500';

  if (metCount === 1) {
    score = 25;
    label = 'Weak';
    color = 'bg-rose-500';
  } else if (metCount === 2) {
    score = 50;
    label = 'Fair';
    color = 'bg-amber-500';
  } else if (metCount === 3) {
    score = 75;
    label = 'Good';
    color = 'bg-emerald-500';
  } else if (metCount === 4) {
    score = 100;
    label = 'Strong';
    color = 'bg-emerald-600';
  }

  return {
    valid: metCount === 4,
    score,
    label,
    color,
    requirements,
  };
}

export interface GoogleAuthResult {
  success: boolean;
  user?: AuthUser;
  redirectUrl?: string;
  requiresLinkVerification?: boolean;
  email?: string;
  error?: string;
}

/**
 * Sign In or Sign Up with Google credential (ID token or OAuth authorization code)
 */
export async function loginWithGoogle(credential: string, redirectUri?: string): Promise<GoogleAuthResult> {
  try {
    const res = await fetch(resolveAuthUrl('/api/auth/google'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ credential, redirectUri }),
    });

    const data = await res.json();

    if (!res.ok) {
      if (res.status === 409 && data.requiresLinkVerification) {
        return {
          success: false,
          requiresLinkVerification: true,
          email: data.email,
          error: data.message || 'An existing account with this email was found. Please enter your password to link your Google account.',
        };
      }

      return {
        success: false,
        error: data.error?.message || 'Google authentication failed.',
      };
    }

    const { accessToken, token, user, redirectUrl } = data.data || {};
    const effectiveToken = accessToken || token;

    if (user) {
      setCurrentUser(user, { rememberMe: true, silent: true });
    }
    if (effectiveToken) {
      setAccessToken(effectiveToken, 15 * 60, { rememberMe: true, silent: true });
    }
    authInitialized = true;
    notifyListeners(false);

    return { success: true, user, redirectUrl };
  } catch {
    return {
      success: false,
      error: 'Could not connect to the server for Google authentication.',
    };
  }
}

/**
 * Link Google identity to existing account by verifying existing password
 */
export async function linkGoogleAccount(
  credential: string,
  password: string,
  redirectUri?: string
): Promise<{ success: boolean; user?: AuthUser; redirectUrl?: string; error?: string }> {
  try {
    const res = await fetch(resolveAuthUrl('/api/auth/google/link'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ credential, password, redirectUri }),
    });

    const data = await res.json();

    if (!res.ok) {
      return {
        success: false,
        error: data.error?.message || 'Failed to link Google account. Please verify your password.',
      };
    }

    const { accessToken, token, user, redirectUrl } = data.data || {};
    const effectiveToken = accessToken || token;

    if (user) {
      setCurrentUser(user, { rememberMe: true, silent: true });
    }
    if (effectiveToken) {
      setAccessToken(effectiveToken, 15 * 60, { rememberMe: true, silent: true });
    }
    authInitialized = true;
    notifyListeners(false);

    return { success: true, user, redirectUrl };
  } catch {
    return {
      success: false,
      error: 'Could not connect to the server. Please try again.',
    };
  }
}

export interface ProfileUpdateInput {
  fullName?: string;
  email?: string;
  phone?: string;
  preferredLanguage?: 'en' | 'am' | 'om';
  orderSmsUpdates?: boolean;
}

export interface PreferencesUpdateInput {
  preferredLanguage?: 'en' | 'am' | 'om';
  orderSmsUpdates?: boolean;
}

export interface AuthMutationResult<T = AuthUser> {
  success: boolean;
  data?: T;
  message?: string;
  field?: string;
  error?: string;
}

/**
 * Update authenticated user's profile and optional preferences on the backend.
 */
export async function updateUserProfile(
  payload: ProfileUpdateInput
): Promise<AuthMutationResult<AuthUser>> {
  try {
    const res = await authFetch('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        field: data?.error?.field,
        error: data?.error?.message || 'Failed to update profile.',
      };
    }
    const updatedUser: AuthUser | undefined = data?.data?.user;
    if (updatedUser) {
      setCurrentUser(updatedUser);
    }
    return {
      success: true,
      data: updatedUser,
      message: data?.message || 'Profile updated successfully.',
    };
  } catch {
    return { success: false, error: 'Network error while updating profile.' };
  }
}

/**
 * Fetch persisted language & SMS preferences from PostgreSQL UserProfile.
 */
export async function getUserPreferences(): Promise<
  AuthMutationResult<{ preferredLanguage: 'en' | 'am' | 'om'; orderSmsUpdates: boolean }>
> {
  try {
    const res = await authFetch('/api/auth/preferences', { method: 'GET' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        error: data?.error?.message || 'Failed to load preferences.',
      };
    }
    return {
      success: true,
      data: {
        preferredLanguage: data?.data?.preferredLanguage || 'en',
        orderSmsUpdates:
          typeof data?.data?.orderSmsUpdates === 'boolean' ? data.data.orderSmsUpdates : true,
      },
    };
  } catch {
    return { success: false, error: 'Network error while loading preferences.' };
  }
}

/**
 * Persist language & order SMS preferences to PostgreSQL UserProfile.
 */
export async function updateUserPreferences(
  payload: PreferencesUpdateInput
): Promise<AuthMutationResult<AuthUser>> {
  try {
    const res = await authFetch('/api/auth/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        field: data?.error?.field,
        error: data?.error?.message || 'Failed to save preferences.',
      };
    }
    const updatedUser: AuthUser | undefined = data?.data?.user;
    if (updatedUser) {
      setCurrentUser(updatedUser);
    } else if (memoryUser) {
      setCurrentUser({
        ...memoryUser,
        ...(data?.data?.preferredLanguage ? { preferredLanguage: data.data.preferredLanguage } : {}),
        ...(typeof data?.data?.orderSmsUpdates === 'boolean'
          ? { orderSmsUpdates: data.data.orderSmsUpdates }
          : {}),
      });
    }
    return {
      success: true,
      data: updatedUser || memoryUser || undefined,
      message: data?.message || 'Preferences saved successfully.',
    };
  } catch {
    return { success: false, error: 'Network error while saving preferences.' };
  }
}

/**
 * Change authenticated user's password and rotate current session token.
 */
export async function changeUserPassword(
  currentPassword: string,
  newPassword: string
): Promise<AuthMutationResult<void>> {
  try {
    const res = await authFetch('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        field: data?.error?.field,
        error: data?.error?.message || 'Failed to update password.',
      };
    }
    const newAccessToken: string | undefined = data?.data?.accessToken || data?.data?.token;
    const rememberFlag =
      typeof data?.data?.rememberMe === 'boolean' ? data.data.rememberMe : undefined;
    if (newAccessToken) {
      setAccessToken(newAccessToken, 15 * 60, { rememberMe: rememberFlag, silent: false });
    }
    return {
      success: true,
      message: data?.message || 'Password updated successfully.',
    };
  } catch {
    return { success: false, error: 'Network error while updating password.' };
  }
}

/**
 * Upload profile avatar image using FormData (field name: "avatar").
 */
export async function uploadUserAvatar(file: File): Promise<AuthMutationResult<AuthUser>> {
  try {
    const formData = new FormData();
    formData.append('avatar', file);
    const res = await authFetch('/api/auth/profile/avatar', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        error: data?.error?.message || 'Failed to upload profile photo.',
      };
    }
    const avatarUrl: string | undefined = data?.data?.avatarUrl || data?.data?.user?.avatarUrl;
    const updatedUser: AuthUser | undefined = data?.data?.user;
    if (updatedUser) {
      setCurrentUser(updatedUser);
    } else if (memoryUser && avatarUrl) {
      setCurrentUser({ ...memoryUser, avatarUrl });
    }
    return {
      success: true,
      data: updatedUser || memoryUser || undefined,
      message: data?.message || 'Profile photo updated.',
    };
  } catch {
    return { success: false, error: 'Network error while uploading profile photo.' };
  }
}

/**
 * Delete current user's profile avatar photo.
 */
export async function deleteUserAvatar(): Promise<AuthMutationResult<AuthUser>> {
  try {
    const res = await authFetch('/api/auth/profile/avatar', {
      method: 'DELETE',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        error: data?.error?.message || 'Failed to remove profile photo.',
      };
    }
    const updatedUser: AuthUser | undefined = data?.data?.user;
    if (updatedUser) {
      setCurrentUser(updatedUser);
    } else if (memoryUser) {
      setCurrentUser({ ...memoryUser, avatarUrl: null });
    }
    return {
      success: true,
      data: updatedUser || memoryUser || undefined,
      message: data?.message || 'Profile photo removed.',
    };
  } catch {
    return { success: false, error: 'Network error while removing profile photo.' };
  }
}

