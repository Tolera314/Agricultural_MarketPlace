import { ApiClientError } from '../services/api';
import {
  enqueueOfflineAction,
  OfflineActionType,
  QueuedOfflineAction,
} from '../services/offlineActionQueue';

/**
 * Determine whether an error represents transient connectivity loss / gateway
 * timeout rather than an authoritative server rejection (4xx / validation / conflict).
 */
export function isQueueableNetworkError(err: unknown): boolean {
  if (err instanceof ApiClientError) {
    if (err.code === 'MAINTENANCE_MODE' || err.code === 'ABORTED') return false;
    return err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504;
  }
  const rec = err as { status?: number; code?: string; message?: string } | null;
  if (!rec) return false;
  if (rec.code === 'MAINTENANCE_MODE' || rec.code === 'ABORTED') return false;
  if (rec.status === 0 || rec.code === 'NETWORK_ERROR' || rec.code === 'TIMEOUT') return true;
  if (typeof rec.message === 'string' && /network request failed|timed out/i.test(rec.message)) {
    return true;
  }
  return false;
}

export interface OfflineDispatchParams<T> {
  userId?: string | null;
  actionType: OfflineActionType;
  endpoint: string;
  method: 'POST' | 'PATCH' | 'PUT';
  payload: Record<string, unknown>;
  label: string;
  execute: () => Promise<T>;
}

export type OfflineDispatchResult<T> =
  | { mode: 'synced'; result: T }
  | { mode: 'queued'; queued: QueuedOfflineAction };

/**
 * Attempt an online mutation and fall back to the user-scoped offline FIFO queue
 * only on true network/gateway failure (never suppressing 4xx validation/conflict errors).
 */
export async function executeOrQueueOffline<T>(
  params: OfflineDispatchParams<T>
): Promise<OfflineDispatchResult<T>> {
  try {
    const result = await params.execute();
    return { mode: 'synced', result };
  } catch (err) {
    if (params.userId && isQueueableNetworkError(err)) {
      const queued = await enqueueOfflineAction({
        userId: params.userId,
        type: params.actionType,
        endpoint: params.endpoint,
        method: params.method,
        payload: params.payload,
        label: params.label,
      });
      return { mode: 'queued', queued };
    }
    throw err;
  }
}
