/**
 * Protected verification-document access for AgriMarket.
 *
 * Identity documents (Fayda ID, Kebele ID, land certificates, driver
 * licenses) are served by `GET /api/onboarding/documents/:filename`, which
 * requires an authenticated session. Plain `<a href>` navigation cannot send
 * the in-memory Bearer token, so documents must be fetched through `authFetch`
 * (which attaches the token, refreshes expired sessions, and retries once)
 * and opened from an authenticated blob URL.
 */

import { authFetch } from './auth';
import { API_BASE_URL } from './apiConfig';
import { ApiClientError } from './errorHandler';

/**
 * Converts a stored document reference into the API path expected by
 * `authFetch`. Absolute URLs that point at the configured API origin are
 * reduced to their path; foreign absolute URLs are returned unchanged so the
 * caller can open them directly.
 */
export function toDocumentApiPath(documentUrl: string): string {
  const trimmed = documentUrl.trim();
  if (trimmed.startsWith('/')) return trimmed;

  const apiOrigin = `${API_BASE_URL}`.replace(/\/+$/, '');
  if (trimmed.startsWith(`${apiOrigin}/`)) {
    return trimmed.slice(apiOrigin.length);
  }
  if (trimmed.startsWith(apiOrigin)) {
    return trimmed.slice(apiOrigin.length) || '/';
  }
  return trimmed;
}

/** True when the URL targets our own authenticated document endpoint. */
export function isProtectedDocumentUrl(documentUrl: string): boolean {
  const path = toDocumentApiPath(documentUrl);
  return path.startsWith('/api/onboarding/documents/');
}

async function extractErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = await res.json();
      const msg = body?.error?.message || body?.error || body?.message;
      if (typeof msg === 'string' && msg.trim()) return msg;
    }
  } catch {
    // fall through to status-based message
  }
  if (res.status === 401) {
    return 'Your session has expired. Please sign in again to view this document.';
  }
  if (res.status === 403) {
    return 'You do not have permission to view this verification document.';
  }
  if (res.status === 404) {
    return 'This document could not be found. It may have been removed.';
  }
  return fallback;
}

/**
 * Opens a protected verification document in a new browser tab.
 *
 * The placeholder tab is opened synchronously (inside the user gesture) so
 * popup blockers do not interfere, then navigated once the authenticated
 * fetch resolves. Rejects with an `ApiClientError` carrying a user-friendly
 * message when the document cannot be loaded.
 */
export async function openProtectedDocument(documentUrl: string): Promise<void> {
  const path = toDocumentApiPath(documentUrl);

  // External absolute URLs (e.g. already-public assets) need no session.
  if (/^https?:\/\//i.test(documentUrl.trim()) && !isProtectedDocumentUrl(documentUrl)) {
    window.open(documentUrl.trim(), '_blank', 'noopener,noreferrer');
    return;
  }

  const pendingTab = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;

  try {
    const res = await authFetch(path, { method: 'GET' });

    if (!res.ok) {
      const message = await extractErrorMessage(res, 'Unable to open the document. Please try again.');
      pendingTab?.close();
      throw new ApiClientError({
        code: res.status === 401 ? 'AUTH_REQUIRED' : res.status === 403 ? 'FORBIDDEN' : 'DOCUMENT_ERROR',
        message,
        status: res.status,
      });
    }

    const blob = await res.blob();
    if (!blob || blob.size === 0) {
      pendingTab?.close();
      throw new ApiClientError({
        code: 'DOCUMENT_EMPTY',
        message: 'The document is empty or could not be read.',
        status: res.status,
      });
    }

    const objectUrl = URL.createObjectURL(blob);
    if (pendingTab && !pendingTab.closed) {
      pendingTab.location.href = objectUrl;
    } else {
      window.open(objectUrl, '_blank', 'noopener,noreferrer');
    }

    // Revoke the object URL shortly after the tab has had time to load it.
    const revokeTimer = setTimeout(() => URL.revokeObjectURL(objectUrl), 60 * 1000);
    (revokeTimer as unknown as { unref?: () => void }).unref?.();
  } catch (err) {
    if (pendingTab && !pendingTab.closed) {
      try {
        pendingTab.close();
      } catch {
        // ignore
      }
    }
    if (err instanceof ApiClientError) throw err;
    throw new ApiClientError({
      code: 'NETWORK_ERROR',
      message: 'Could not connect to the document service. Please check your connection and try again.',
      status: 0,
    });
  }
}
