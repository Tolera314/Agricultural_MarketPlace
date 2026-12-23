import { ChatMessage } from '../types';

export type ChatDeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface SyncableChatMessage extends ChatMessage {
  clientMessageId?: string;
  deliveryStatus?: ChatDeliveryStatus;
}

/**
 * Compute bounded exponential backoff delay with +/- 25% jitter (ms).
 */
export function computeJitteredBackoffMs(
  attempt: number,
  baseMs = 1000,
  maxMs = 30_000,
  randomFactor = Math.random()
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const raw = Math.min(maxMs, baseMs * Math.pow(2, safeAttempt));
  const jitter = 0.75 + Math.max(0, Math.min(1, randomFactor)) * 0.5;
  return Math.round(raw * jitter);
}

/**
 * Determine effective message status badge for a message sent by the current user.
 */
export function resolveChatMessageStatus(msg: SyncableChatMessage): ChatDeliveryStatus {
  if (msg.deliveryStatus === 'sending' || msg.deliveryStatus === 'failed') {
    return msg.deliveryStatus;
  }
  if (msg.isRead || msg.readAt || msg.deliveryStatus === 'read') return 'read';
  if (msg.deliveryStatus === 'delivered') return 'delivered';
  return 'sent';
}

const STATUS_RANK: Record<ChatDeliveryStatus, number> = {
  failed: 0,
  sending: 1,
  sent: 2,
  delivered: 3,
  read: 4,
};

/**
 * Merge existing messages with newly fetched / socket-pushed messages while deduplicating
 * by unique database `id` AND `clientMessageId`, preserving chronological order.
 */
export function mergeAndDeduplicateMessages(
  existing: SyncableChatMessage[],
  incoming: SyncableChatMessage[]
): SyncableChatMessage[] {
  const byKey = new Map<string, SyncableChatMessage>();
  const clientToIdKey = new Map<string, string>();

  const upsert = (raw: SyncableChatMessage) => {
    const clientKey = raw.clientMessageId ? `client:${raw.clientMessageId}` : null;
    const realId =
      raw.id && !raw.id.startsWith('tmp-') && !raw.id.startsWith('local-') ? raw.id : null;

    let mapKey = realId ? `id:${realId}` : clientKey || `id:${raw.id}`;

    // If an optimistic client entry is already stored under its clientKey, migrate it to id:<realId>.
    if (realId && clientKey && byKey.has(clientKey)) {
      const prev = byKey.get(clientKey)!;
      byKey.delete(clientKey);
      byKey.set(`id:${realId}`, prev);
      clientToIdKey.set(clientKey, `id:${realId}`);
    } else if (clientKey && clientToIdKey.has(clientKey)) {
      mapKey = clientToIdKey.get(clientKey)!;
    }

    const prev = byKey.get(mapKey);
    if (!prev) {
      if (realId && clientKey) clientToIdKey.set(clientKey, mapKey);
      byKey.set(mapKey, {
        ...raw,
        deliveryStatus: resolveChatMessageStatus(raw),
      });
      return;
    }

    const prevStatus = resolveChatMessageStatus(prev);
    const nextStatus = resolveChatMessageStatus(raw);
    const mergedStatus =
      STATUS_RANK[nextStatus] >= STATUS_RANK[prevStatus] ? nextStatus : prevStatus;

    byKey.set(mapKey, {
      ...prev,
      ...raw,
      isRead: Boolean(prev.isRead || raw.isRead || mergedStatus === 'read'),
      readAt: raw.readAt ?? prev.readAt,
      clientMessageId: raw.clientMessageId ?? prev.clientMessageId,
      deliveryStatus: mergedStatus,
    });
  };

  for (const item of existing) upsert(item);
  for (const item of incoming) upsert(item);

  return Array.from(byKey.values()).sort((a, b) => {
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (ta !== tb) return ta - tb;
    return String(a.id).localeCompare(String(b.id));
  });
}
