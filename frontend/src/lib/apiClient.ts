'use client';

import { authFetch } from './auth';
import { getApiBaseUrl } from './apiConfig';
import {
  safeParseApiResponse,
  ApiClientError,
  getHumanReadableErrorMessage,
} from './errorHandler';

export async function requestApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await authFetch(path, options);
  } catch (netErr: any) {
    throw new ApiClientError({
      code: 'NETWORK_ERROR',
      message: getHumanReadableErrorMessage(netErr),
      status: 0,
    });
  }

  const parsed = await safeParseApiResponse<T>(res);

  if (!parsed.ok) {
    throw new ApiClientError(
      parsed.error || {
        message: getHumanReadableErrorMessage(res.status),
        status: res.status,
      }
    );
  }

  return parsed.data as T;
}

export function resolveBackendMediaUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/')) {
    return `${getApiBaseUrl()}${trimmed}`;
  }
  return trimmed;
}
