import type { Href } from 'expo-router';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import { homeRouteForRole } from '../app/index';
import type { Role } from '../types';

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
  return pending;
}

export function stashPendingGoogleLink(link: PendingGoogleLink): void {
  pendingLink = link;
}

export function consumePendingGoogleLink(): PendingGoogleLink | null {
  const link = pendingLink;
  pendingLink = null;
  return link;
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
    redirect &&
    redirect.startsWith('/') &&
    !redirect.startsWith('//') &&
    !redirect.includes('://') &&
    user.role === 'BUYER' &&
    user.onboardingStatus !== 'PENDING_ROLE'
      ? (redirect as Href)
      : null;
  return safeRedirect ?? homeRouteForRole(user.role, user.onboardingStatus);
}
