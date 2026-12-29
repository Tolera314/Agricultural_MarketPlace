/**
 * Protected verification-document access for AgriMarket.
 *
 * Identity documents (Fayda ID, Kebele ID, land certificates, driver
 * licenses) are served by `GET /api/onboarding/documents/:filename`, which
 * requires an authenticated session. Plain `<a href>` navigation cannot send
 * the in-memory Bearer token, so documents must be fetched through `authFetch`
 * (which attaches the token, refreshes expired sessions, and retries once)
 * and surfaced via an authenticated object URL with explicit MIME normalization.
 */

import { authFetch } from './auth';
import { API_BASE_URL } from './apiConfig';
import { ApiClientError } from './errorHandler';

export interface FetchedDocumentAsset {
  blob: Blob;
  objectUrl: string;
  mimeType: string;
  isPdf: boolean;
  isImage: boolean;
  isExternal: boolean;
  fileName: string;
  revoke: () => void;
}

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

function extractFileName(sourceUrl: string): string {
  const withoutHash = sourceUrl.split('#')[0] || '';
  const withoutQuery = withoutHash.split('?')[0] || '';
  const leaf = withoutQuery.split('/').pop()?.trim();
  return leaf || 'verification-document';
}

function sniffMimeFromMagicBytes(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function mimeFromExtension(fileName: string): string | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}

async function normalizeDocumentBlob(
  blob: Blob,
  fileName: string,
  headerContentType?: string | null
): Promise<{ blob: Blob; mimeType: string }> {
  const rawBlobType = blob.type?.split(';')[0]?.trim().toLowerCase() || '';
  const rawHeaderType = headerContentType?.split(';')[0]?.trim().toLowerCase() || '';
  const declaredType =
    rawBlobType && rawBlobType !== 'application/octet-stream'
      ? rawBlobType
      : rawHeaderType && rawHeaderType !== 'application/octet-stream'
      ? rawHeaderType
      : '';

  if (declaredType === 'application/pdf' || declaredType.startsWith('image/')) {
    const normalized =
      blob.type === declaredType ? blob : new Blob([blob], { type: declaredType });
    return { blob: normalized, mimeType: declaredType };
  }

  let sniffed: string | null = null;
  if (typeof blob.slice === 'function') {
    try {
      const headerSlice = await blob.slice(0, 12).arrayBuffer();
      sniffed = sniffMimeFromMagicBytes(new Uint8Array(headerSlice));
    } catch {
      // Fallback to filename extension below
    }
  }

  const resolvedMime = sniffed || mimeFromExtension(fileName) || 'application/octet-stream';
  const normalized =
    blob.type === resolvedMime ? blob : new Blob([blob], { type: resolvedMime });
  return { blob: normalized, mimeType: resolvedMime };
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
 * Fetches a protected verification document as an authenticated Blob + objectUrl
 * with automatic PDF/image MIME normalization for inline preview and download.
 */
export async function fetchProtectedDocument(documentUrl: string): Promise<FetchedDocumentAsset> {
  const trimmed = documentUrl.trim();
  const path = toDocumentApiPath(trimmed);
  const fileName = extractFileName(trimmed);

  // External absolute URLs (e.g. direct public assets) need no session fetch
  if (/^https?:\/\//i.test(trimmed) && !isProtectedDocumentUrl(trimmed)) {
    const extMime = mimeFromExtension(fileName) || 'application/octet-stream';
    const isPdf = extMime === 'application/pdf';
    const isImage = extMime.startsWith('image/');
    return {
      blob: new Blob([], { type: extMime }),
      objectUrl: trimmed,
      mimeType: extMime,
      isPdf,
      isImage,
      isExternal: true,
      fileName,
      revoke: () => {},
    };
  }

  let res: Response;
  try {
    res = await authFetch(path, { method: 'GET' });
  } catch (err) {
    if (err instanceof ApiClientError) throw err;
    throw new ApiClientError({
      code: 'NETWORK_ERROR',
      message: 'Could not connect to the document service. Please check your connection and try again.',
      status: 0,
    });
  }

  if (!res.ok) {
    const message = await extractErrorMessage(res, 'Unable to open the document. Please try again.');
    throw new ApiClientError({
      code: res.status === 401 ? 'AUTH_REQUIRED' : res.status === 403 ? 'FORBIDDEN' : 'DOCUMENT_ERROR',
      message,
      status: res.status,
    });
  }

  const rawBlob = await res.blob();
  if (!rawBlob || rawBlob.size === 0) {
    throw new ApiClientError({
      code: 'DOCUMENT_EMPTY',
      message: 'The document is empty or could not be read.',
      status: res.status,
    });
  }

  const { blob, mimeType } = await normalizeDocumentBlob(
    rawBlob,
    fileName,
    res.headers?.get?.('content-type')
  );
  const objectUrl = URL.createObjectURL(blob);
  const safeName =
    mimeType === 'application/pdf' && !fileName.toLowerCase().endsWith('.pdf')
      ? `${fileName}.pdf`
      : fileName;

  return {
    blob,
    objectUrl,
    mimeType,
    isPdf: mimeType === 'application/pdf',
    isImage: mimeType.startsWith('image/'),
    isExternal: false,
    fileName: safeName,
    revoke: () => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore revocation errors
      }
    },
  };
}

/** Triggers a browser download for a fetched document asset. */
export function triggerDocumentDownload(
  asset: Pick<FetchedDocumentAsset, 'objectUrl' | 'fileName'>
): void {
  if (typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = asset.objectUrl;
  link.download = asset.fileName || 'verification-document';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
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
  const trimmed = documentUrl.trim();

  // External absolute URLs need no session fetch or placeholder tab
  if (/^https?:\/\//i.test(trimmed) && !isProtectedDocumentUrl(trimmed)) {
    window.open(trimmed, '_blank', 'noopener,noreferrer');
    return;
  }

  const pendingTab = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;

  try {
    const asset = await fetchProtectedDocument(trimmed);

    if (pendingTab && !pendingTab.closed) {
      pendingTab.location.href = asset.objectUrl;
    } else {
      window.open(asset.objectUrl, '_blank', 'noopener,noreferrer');
    }

    // Revoke the object URL shortly after the tab has had time to load it.
    const revokeTimer = setTimeout(() => asset.revoke(), 60 * 1000);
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
