import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiClientError, apiFetch, refreshSessionTokens } from './api';
import { createIdempotencyKey } from '../utils/format';

export type OfflineActionType =
  | 'DELIVERY_STATUS'
  | 'INTERCITY_MILESTONE'
  | 'GATE_HANDOVER'
  | 'INCIDENT_REPORT';

export interface QueuedOfflineAction {
  id: string;
  idempotencyKey: string;
  userId: string;
  type: OfflineActionType;
  endpoint: string;
  method: 'POST' | 'PATCH' | 'PUT';
  payload: Record<string, unknown>;
  label: string;
  createdAt: string;
  retryCount: number;
}

export interface FailedOfflineAction extends QueuedOfflineAction {
  failedAt: string;
  errorStatus?: number;
  errorMessage: string;
}

export interface OfflineActionStorageAdapter {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

export interface FlushOfflineResult {
  synced: number;
  remaining: number;
  failed: number;
}

export const MAX_OFFLINE_ACTIONS = 100;
const QUEUE_KEY_PREFIX = 'agrimarket_offline_actions_v1_';
const FAILED_KEY_PREFIX = 'agrimarket_offline_failed_v1_';

let storageAdapter: OfflineActionStorageAdapter = AsyncStorage;
const inFlightByUser = new Map<string, Promise<FlushOfflineResult>>();
const listeners = new Set<() => void>();

export function setOfflineActionQueueStorage(adapter: OfflineActionStorageAdapter): void {
  storageAdapter = adapter;
}

export function subscribeOfflineActionQueue(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function notifyListeners(): void {
  listeners.forEach((fn) => fn());
}

function queueKey(userId: string): string {
  return `${QUEUE_KEY_PREFIX}${userId}`;
}

function failedKey(userId: string): string {
  return `${FAILED_KEY_PREFIX}${userId}`;
}

function isValidQueuedAction(value: unknown): value is QueuedOfflineAction {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<QueuedOfflineAction>;
  return (
    typeof r.id === 'string' &&
    r.id.length > 0 &&
    typeof r.idempotencyKey === 'string' &&
    typeof r.userId === 'string' &&
    r.userId.length > 0 &&
    typeof r.endpoint === 'string' &&
    r.endpoint.startsWith('/api/') &&
    (r.method === 'POST' || r.method === 'PATCH' || r.method === 'PUT') &&
    r.payload !== null &&
    typeof r.payload === 'object'
  );
}

export async function getQueuedOfflineActions(userId?: string | null): Promise<QueuedOfflineAction[]> {
  if (!userId) return [];
  try {
    const raw = await storageAdapter.getItem(queueKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidQueuedAction) : [];
  } catch {
    return [];
  }
}

export async function getFailedOfflineActions(userId?: string | null): Promise<FailedOfflineAction[]> {
  if (!userId) return [];
  try {
    const raw = await storageAdapter.getItem(failedKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FailedOfflineAction[]) : [];
  } catch {
    return [];
  }
}

export async function enqueueOfflineAction(params: {
  userId: string;
  type: OfflineActionType;
  endpoint: string;
  method: 'POST' | 'PATCH' | 'PUT';
  payload: Record<string, unknown>;
  label: string;
}): Promise<QueuedOfflineAction> {
  if (!params.userId || !params.endpoint.startsWith('/api/')) {
    throw new Error('Invalid offline action target.');
  }

  const current = await getQueuedOfflineActions(params.userId);
  const item: QueuedOfflineAction = {
    id: createIdempotencyKey('qact'),
    idempotencyKey: createIdempotencyKey('idem'),
    userId: params.userId,
    type: params.type,
    endpoint: params.endpoint,
    method: params.method,
    payload: params.payload,
    label: params.label,
    createdAt: new Date().toISOString(),
    retryCount: 0,
  };

  const next = [...current, item];
  const bounded =
    next.length > MAX_OFFLINE_ACTIONS
      ? next.slice(next.length - MAX_OFFLINE_ACTIONS)
      : next;

  await storageAdapter.setItem(queueKey(params.userId), JSON.stringify(bounded));
  notifyListeners();
  return item;
}

export async function dismissFailedOfflineAction(userId: string, actionId: string): Promise<void> {
  if (!userId) return;
  const failed = await getFailedOfflineActions(userId);
  const next = failed.filter((f) => f.id !== actionId);
  if (next.length === 0) {
    await storageAdapter.removeItem(failedKey(userId)).catch(() => {});
  } else {
    await storageAdapter.setItem(failedKey(userId), JSON.stringify(next));
  }
  notifyListeners();
}

export async function clearOfflineActionsForUser(userId?: string | null): Promise<void> {
  if (!userId) return;
  await Promise.all([
    storageAdapter.removeItem(queueKey(userId)).catch(() => {}),
    storageAdapter.removeItem(failedKey(userId)).catch(() => {}),
  ]);
  notifyListeners();
}

function isPermanentMutationFailure(err: unknown): { permanent: boolean; status?: number; message: string } {
  if (err instanceof ApiClientError) {
    if (err.status === 400 || err.status === 403 || err.status === 404 || err.status === 409 || err.status === 410) {
      return { permanent: true, status: err.status, message: err.message };
    }
    return { permanent: false, status: err.status, message: err.message };
  }
  const msg = err instanceof Error ? err.message : 'Unable to sync queued action.';
  return { permanent: false, message: msg };
}

export type OfflineActionExecutor = (action: QueuedOfflineAction) => Promise<void>;

const defaultExecutor: OfflineActionExecutor = async (action) => {
  await apiFetch(action.endpoint, {
    method: action.method,
    headers: { 'X-Idempotency-Key': action.idempotencyKey },
    body: JSON.stringify({
      ...action.payload,
      idempotencyKey: action.payload.idempotencyKey ?? action.idempotencyKey,
    }),
  });
};

export async function flushOfflineActions(
  userId?: string | null,
  executor: OfflineActionExecutor = defaultExecutor
): Promise<FlushOfflineResult> {
  if (!userId) return { synced: 0, remaining: 0, failed: 0 };

  const existing = inFlightByUser.get(userId);
  if (existing) return existing;

  const promise = (async (): Promise<FlushOfflineResult> => {
    let queue = await getQueuedOfflineActions(userId);
    const failed = await getFailedOfflineActions(userId);
    if (queue.length === 0) {
      return { synced: 0, remaining: 0, failed: failed.length };
    }

    queue.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    let synced = 0;
    const nextFailed = [...failed];

    while (queue.length > 0) {
      const head = queue[0];
      try {
        await executor(head);
        synced += 1;
        queue = queue.slice(1);
      } catch (err: unknown) {
        if (err instanceof ApiClientError && err.status === 401) {
          const refreshed = await refreshSessionTokens();
          if (refreshed) {
            try {
              await executor(head);
              synced += 1;
              queue = queue.slice(1);
              continue;
            } catch (retryErr: unknown) {
              const info = isPermanentMutationFailure(retryErr);
              if (info.permanent) {
                nextFailed.push({
                  ...head,
                  failedAt: new Date().toISOString(),
                  errorStatus: info.status,
                  errorMessage: info.message,
                });
                queue = queue.slice(1);
                continue;
              }
              break;
            }
          }
          break;
        }

        const info = isPermanentMutationFailure(err);
        if (info.permanent) {
          nextFailed.push({
            ...head,
            failedAt: new Date().toISOString(),
            errorStatus: info.status,
            errorMessage: info.message,
          });
          queue = queue.slice(1);
          continue;
        }

        // Transient error (offline, 5xx, timeout): stop FIFO processing cleanly.
        queue = [{ ...head, retryCount: head.retryCount + 1 }, ...queue.slice(1)];
        break;
      }
    }

    if (queue.length === 0) {
      await storageAdapter.removeItem(queueKey(userId)).catch(() => {});
    } else {
      await storageAdapter.setItem(queueKey(userId), JSON.stringify(queue));
    }

    if (nextFailed.length > 0) {
      await storageAdapter.setItem(failedKey(userId), JSON.stringify(nextFailed.slice(-25)));
    }

    notifyListeners();
    return {
      synced,
      remaining: queue.length,
      failed: nextFailed.length,
    };
  })();

  inFlightByUser.set(userId, promise);
  try {
    return await promise;
  } finally {
    inFlightByUser.delete(userId);
  }
}
