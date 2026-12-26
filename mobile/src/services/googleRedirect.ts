import type { Href } from 'expo-router';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import { homeRouteForRole } from '../app/index';
import { sanitizeInternalRedirect } from '../utils/navigation';
import type { Role } from '../types';

const PENDING_GOOGLE_AUTH_KEY = 'agrimarket_pending_google_oauth';
const PENDING_GOOGLE_LINK_KEY = 'agrimarket_pending_google_link';
const OAUTH_NONCE_TTL_MS = 10 * 60 * 1000;

/**
 * Native Google Sign-In flow helpers.
 *
 * Google OAuth Web clients only accept https redirect URIs, so the app cannot send
 * its custom scheme (agrimarket:// / exp://) directly to Google. Instead the app
 * sends the user to Google with the backend's https callback
 * (EXPO_PUBLIC_GOOGLE_REDIRECT_URI -> GET /api/auth/google/mobile-callback), which
 * 302-redirects back into the app via a deep link carrying `code` + `state`.
 * The app then exchanges the code through the existing POST /api/auth/google.
 */

export const GOOGLE_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID?.trim() || '';
export const GOOGLE_REDIRECT_URI = process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI?.trim() || '';

const GOOGLE_AUTH_PATH = 'auth/google';
const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';

export type GoogleAuthMode = 'signin' | 'link';

export interface PendingGoogleAuth {
  state: string;
  mode: GoogleAuthMode;
  redirect?: string;
}

export interface PendingGoogleLink {
  credential: string;
  redirectUri?: string;
  email?: string;
  message?: string;
}

let pendingAuth: PendingGoogleAuth | null = null;
let pendingLink: PendingGoogleLink | null = null;

export function isGoogleRedirectConfigured(): boolean {
  return Boolean(GOOGLE_CLIENT_ID && GOOGLE_REDIRECT_URI);
}

/**
 * Builds the Google authorization URL and records the expected `state` value.
 * `state` is a JSON payload { n: nonce, r: returnUrl } — the backend callback
 * reads `r` to know where to bounce the user, and the app verifies the whole
 * string on return for CSRF protection.
 */
export async function buildGoogleAuthUrl(mode: GoogleAuthMode, redirect?: string): Promise<string> {
  const nonce = Crypto.randomUUID();
  const returnUrl = Linking.createURL(GOOGLE_AUTH_PATH);
  const state = JSON.stringify({ n: nonce, r: returnUrl });
  pendingAuth = { state, mode, ...(redirect ? { redirect } : {}) };
  await SecureStore.setItemAsync(
    PENDING_GOOGLE_AUTH_KEY,
    JSON.stringify({ ...pendingAuth, expiresAt: Date.now() + OAUTH_NONCE_TTL_MS })
  ).catch(() => {});

  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  return `${GOOGLE_AUTHORIZE_URL}?${params.toString()}`;
}

export function consumePendingGoogleAuth(): PendingGoogleAuth | null {
  const pending = pendingAuth;
  pendingAuth = null;
  void SecureStore.deleteItemAsync(PENDING_GOOGLE_AUTH_KEY).catch(() => {});
  return pending;
}

export async function consumePendingGoogleAuthAsync(): Promise<PendingGoogleAuth | null> {
  if (pendingAuth) {
    return consumePendingGoogleAuth();
  }
  try {
    const raw = await SecureStore.getItemAsync(PENDING_GOOGLE_AUTH_KEY);
    await SecureStore.deleteItemAsync(PENDING_GOOGLE_AUTH_KEY).catch(() => {});
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingGoogleAuth & { expiresAt?: number };
    if (parsed.expiresAt && parsed.expiresAt < Date.now()) {
      return null;
    }
    return {
      state: parsed.state,
      mode: parsed.mode,
      ...(parsed.redirect ? { redirect: parsed.redirect } : {}),
    };
  } catch {
    return null;
  }
}

export function stashPendingGoogleLink(link: PendingGoogleLink): void {
  pendingLink = link;
  void SecureStore.setItemAsync(
    PENDING_GOOGLE_LINK_KEY,
    JSON.stringify({ ...link, expiresAt: Date.now() + OAUTH_NONCE_TTL_MS })
  ).catch(() => {});
}

export async function stashPendingGoogleLinkAsync(link: PendingGoogleLink): Promise<void> {
  pendingLink = link;
  await SecureStore.setItemAsync(
    PENDING_GOOGLE_LINK_KEY,
    JSON.stringify({ ...link, expiresAt: Date.now() + OAUTH_NONCE_TTL_MS })
  ).catch(() => {});
}

export function consumePendingGoogleLink(): PendingGoogleLink | null {
  const link = pendingLink;
  pendingLink = null;
  void SecureStore.deleteItemAsync(PENDING_GOOGLE_LINK_KEY).catch(() => {});
  return link;
}

export async function consumePendingGoogleLinkAsync(): Promise<PendingGoogleLink | null> {
  if (pendingLink) {
    return consumePendingGoogleLink();
  }
  try {
    const raw = await SecureStore.getItemAsync(PENDING_GOOGLE_LINK_KEY);
    await SecureStore.deleteItemAsync(PENDING_GOOGLE_LINK_KEY).catch(() => {});
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingGoogleLink & { expiresAt?: number };
    if (parsed.expiresAt && parsed.expiresAt < Date.now()) {
      return null;
    }
    const { expiresAt: _expiresAt, ...link } = parsed;
    return link;
  } catch {
    return null;
  }
}

export function describeGoogleAuthError(error?: string, description?: string): string {
  switch (error) {
    case 'access_denied':
      return 'Google sign-in was cancelled.';
    case 'redirect_uri_mismatch':
      return 'OAuth redirect mismatch. EXPO_PUBLIC_GOOGLE_REDIRECT_URI must be registered as an authorized redirect URI on the Google Web client.';
    case 'invalid_client':
    case 'unauthorized_client':
      return 'Google OAuth client configuration is invalid. Check EXPO_PUBLIC_GOOGLE_CLIENT_ID and the Google Cloud Console settings.';
    case 'invalid_request':
      return description
        ? `Google rejected the sign-in request: ${description}`
        : 'Google rejected the sign-in request (invalid_request). Check the OAuth client and redirect URI configuration.';
    case 'DEVELOPER_ERROR':
      return 'Google sign-in is not configured correctly for this app (DEVELOPER_ERROR). Check the OAuth client IDs and package/SHA-1 settings.';
    case 'missing_code':
      return 'Google did not return an authorization code. Please try again.';
    default:
      return description || 'Google sign-in failed. Please try again.';
  }
}

/**
 * Resolves the post-Google-auth destination, honoring safe internal BUYER
 * redirect paths while preserving onboarding guards for new accounts.
 */
export function resolvePostGoogleRoute(
  user: { role?: Role | null; onboardingStatus?: string | null },
  redirect?: string | null
): Href {
  const safeRedirect =
    user.role === 'BUYER' && user.onboardingStatus !== 'PENDING_ROLE'
      ? sanitizeInternalRedirect(redirect, ['/(buyer)/', '/shared/'])
      : null;
  return safeRedirect ?? homeRouteForRole(user.role, user.onboardingStatus);
}
