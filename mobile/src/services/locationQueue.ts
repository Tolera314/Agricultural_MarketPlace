import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueuedLocationFix } from '../types';
import { isValidCoordinate } from '../utils/location';
import { unwrapResponse } from '../utils/format';
import { locationApi } from './locationApi';

export const OFFLINE_QUEUE_KEY = 'agrimarket_offline_location_queue_v1';
export const MAX_OFFLINE_QUEUE_SIZE = 200;
const BATCH_CHUNK_SIZE = 50;

export interface QueueStorageAdapter {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

let storageAdapter: QueueStorageAdapter = AsyncStorage;
let inFlightFlush: Promise<{ synced: number; remaining: number }> | null = null;

/** Allow tests to swap storage cleanly without native RN bindings. */
export function setLocationQueueStorage(adapter: QueueStorageAdapter): void {
  storageAdapter = adapter;
}

function isValidQueuedFix(candidate: unknown): candidate is QueuedLocationFix {
  if (!candidate || typeof candidate !== 'object') return false;
  const rec = candidate as Partial<QueuedLocationFix>;
  return (
    isValidCoordinate(rec.latitude, rec.longitude) &&
    typeof rec.recordedAt === 'string' &&
    !Number.isNaN(new Date(rec.recordedAt).getTime())
  );
}

export async function getQueuedLocations(): Promise<QueuedLocationFix[]> {
  try {
    const raw = await storageAdapter.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidQueuedFix);
  } catch {
    return [];
  }
}

export async function getQueuedLocationCount(): Promise<number> {
  const list = await getQueuedLocations();
  return list.length;
}

export async function enqueueOfflineLocation(fix: QueuedLocationFix): Promise<number> {
  if (!isValidQueuedFix(fix)) return getQueuedLocationCount();
  const current = await getQueuedLocations();
  const next = [...current, fix];
  const bounded =
    next.length > MAX_OFFLINE_QUEUE_SIZE
      ? next.slice(next.length - MAX_OFFLINE_QUEUE_SIZE)
      : next;
  await storageAdapter.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(bounded));
  return bounded.length;
}

export async function clearOfflineLocations(): Promise<void> {
  await storageAdapter.removeItem(OFFLINE_QUEUE_KEY).catch(() => {});
}

export async function flushOfflineLocations(
  sender: (chunk: QueuedLocationFix[]) => Promise<number> = async (chunk) => {
    const res = await locationApi.syncBatchLocations(chunk);
    const data = unwrapResponse<{ accepted?: number }>(res);
    return data?.accepted ?? chunk.length;
  }
): Promise<{ synced: number; remaining: number }> {
  if (inFlightFlush) return inFlightFlush;

  inFlightFlush = (async () => {
    let queue = await getQueuedLocations();
    if (queue.length === 0) return { synced: 0, remaining: 0 };

    // Sort chronologically before uploading so server location history remains ordered.
    queue.sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());

    let totalSynced = 0;
    while (queue.length > 0) {
      const chunk = queue.slice(0, BATCH_CHUNK_SIZE);
      try {
        await sender(chunk);
        totalSynced += chunk.length;
        queue = queue.slice(chunk.length);
        if (queue.length === 0) {
          await clearOfflineLocations();
        } else {
          await storageAdapter.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
        }
      } catch {
        break;
      }
    }

    return { synced: totalSynced, remaining: queue.length };
  })().finally(() => {
    inFlightFlush = null;
  });

  return inFlightFlush;
}
