import { io, type Socket } from 'socket.io-client';
import { ChatMessage, LiveSocketLocationEvent, TrackingCoordinate } from '../types';
import { API_BASE_URL, getAccessToken, refreshSessionTokens } from './api';

export type SocketConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface TrackingJoinTarget {
  deliveryId?: string;
  orderId?: string;
  shipmentId?: string;
}

export interface TrackingSnapshotEvent {
  deliveryJobId?: string | null;
  shipmentId?: string | null;
  status?: string;
  trackingActive?: boolean;
  currentLocation?: TrackingCoordinate | null;
}

export interface TrackingStatusEvent {
  deliveryJobId?: string;
  shipmentId?: string;
  orderId?: string;
  status?: string;
  trackingActive?: boolean;
  updatedAt?: string;
}

export interface TrackingStoppedEvent {
  deliveryJobId?: string;
  shipmentId?: string;
  orderId?: string;
  reason?: string;
  stoppedAt?: string;
}

export interface WorkerLocationEmitPayload {
  latitude: number;
  longitude: number;
  accuracy?: number;
  heading?: number;
  speed?: number;
  recordedAt?: string;
  deliveryJobId?: string;
  shipmentId?: string;
}

export interface ChatPushMessageEvent {
  conversationId: string;
  message: ChatMessage;
}

export interface ChatStatusPushEvent {
  conversationId: string;
  status: 'sent' | 'delivered' | 'read';
  messageId?: string;
  actorId?: string;
  readCount?: number;
  occurredAt?: string;
}

interface AckEnvelope {
  ok?: boolean;
  error?: string;
  code?: string;
  message?: string;
}

export interface TrackingEventHandlers {
  onSnapshot?: (ev: TrackingSnapshotEvent) => void;
  onLocation?: (ev: LiveSocketLocationEvent) => void;
  onStatus?: (ev: TrackingStatusEvent) => void;
  onStopped?: (ev: TrackingStoppedEvent) => void;
  onConnectionChange?: (state: SocketConnectionState) => void;
}

export interface ChatEventHandlers {
  onMessage?: (ev: ChatPushMessageEvent) => void;
  onStatus?: (ev: ChatStatusPushEvent) => void;
  onConversationUpdated?: (ev: ChatPushMessageEvent) => void;
  onConnectionChange?: (state: SocketConnectionState) => void;
  onReconnect?: () => void;
}

let socket: Socket | null = null;
let socketToken: string | null = null;
let currentState: SocketConnectionState = 'disconnected';
let refreshingSocketAuth = false;
let hasEverConnected = false;

const stateListeners = new Set<(state: SocketConnectionState) => void>();
const reconnectListeners = new Set<() => void>();
const activeRoomTargets = new Map<string, TrackingJoinTarget>();
const activeChatRooms = new Set<string>();

function roomKey(target: TrackingJoinTarget): string {
  return JSON.stringify({
    deliveryId: target.deliveryId || '',
    orderId: target.orderId || '',
    shipmentId: target.shipmentId || '',
  });
}

function notifyState(next: SocketConnectionState): void {
  currentState = next;
  stateListeners.forEach((fn) => fn(next));
}

export function getSocketState(): SocketConnectionState {
  return currentState;
}

export function getJoinedRoomCount(): number {
  return activeRoomTargets.size;
}

export function getJoinedChatRoomCount(): number {
  return activeChatRooms.size;
}

export function disconnectSocket(): void {
  activeRoomTargets.clear();
  activeChatRooms.clear();
  hasEverConnected = false;
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  socketToken = null;
  notifyState('disconnected');
}

export function ensureTrackingSocket(): Socket | null {
  const token = getAccessToken();
  if (!token) {
    disconnectSocket();
    return null;
  }

  if (socket && socketToken === token) {
    if (!socket.connected) {
      socket.connect();
    }
    return socket;
  }

  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }

  socketToken = token;
  hasEverConnected = false;
  notifyState('connecting');

  socket = io(API_BASE_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15_000,
    randomizationFactor: 0.5,
  });

  socket.on('connect', () => {
    const isReconnect = hasEverConnected;
    hasEverConnected = true;
    notifyState('connected');

    if (socket) {
      for (const target of activeRoomTargets.values()) {
        socket.emit('tracking:join', target);
      }
      for (const conversationId of activeChatRooms) {
        socket.emit('chat:join', { conversationId });
      }
    }
    if (isReconnect) {
      reconnectListeners.forEach((fn) => fn());
    }
  });

  socket.on('disconnect', () => {
    notifyState('disconnected');
  });

  socket.on('connect_error', async (err: Error) => {
    notifyState('reconnecting');
    const msg = String(err?.message || '').toUpperCase();
    const isAuthErr =
      msg.includes('TOKEN') ||
      msg.includes('AUTH') ||
      msg.includes('EXPIRED') ||
      msg.includes('INVALID');
    if (isAuthErr && !refreshingSocketAuth) {
      refreshingSocketAuth = true;
      try {
        const refreshed = await refreshSessionTokens();
        const latestToken = getAccessToken();
        if (refreshed && socket && latestToken) {
          socketToken = latestToken;
          socket.auth = { token: latestToken };
          socket.connect();
        }
      } finally {
        refreshingSocketAuth = false;
      }
      return;
    }

    const latestToken = getAccessToken();
    if (socket && latestToken && latestToken !== socketToken) {
      socketToken = latestToken;
      socket.auth = { token: latestToken };
    }
  });

  socket.io?.on?.('reconnect_attempt', () => {
    const latestToken = getAccessToken();
    if (socket && latestToken) {
      socketToken = latestToken;
      socket.auth = { token: latestToken };
    }
    notifyState('reconnecting');
  });

  return socket;
}

export async function joinTrackingRoom(
  target: TrackingJoinTarget
): Promise<AckEnvelope & TrackingSnapshotEvent> {
  activeRoomTargets.set(roomKey(target), target);

  const s = ensureTrackingSocket();
  if (!s) {
    return { ok: false, error: 'NO_AUTH', message: 'Not authenticated' };
  }

  if (!s.connected) {
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(resolve, 4000);
      s.once('connect', () => {
        clearTimeout(timeout);
        resolve();
      });
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, error: 'TIMEOUT' });
      }
    }, 5000);

    s.emit('tracking:join', target, (ack: (AckEnvelope & TrackingSnapshotEvent) | undefined) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ack ?? { ok: false, error: 'NO_ACK' });
    });
  });
}

export function leaveTrackingRoom(target: TrackingJoinTarget): void {
  activeRoomTargets.delete(roomKey(target));
  if (!socket?.connected) return;
  socket.emit('tracking:leave', target);
}

export async function emitWorkerLocationOverSocket(
  payload: WorkerLocationEmitPayload
): Promise<boolean> {
  const s = ensureTrackingSocket();
  if (!s || !s.connected) return false;

  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 4000);
    s.emit('worker:location', payload, (ack: AckEnvelope | undefined) => {
      clearTimeout(timer);
      resolve(Boolean(ack?.ok));
    });
  });
}

export function subscribeTrackingEvents(handlers: TrackingEventHandlers): () => void {
  const s = ensureTrackingSocket();

  const handleSnap = (ev: TrackingSnapshotEvent) => handlers.onSnapshot?.(ev);
  const handleLoc = (ev: LiveSocketLocationEvent) => handlers.onLocation?.(ev);
  const handleStatus = (ev: TrackingStatusEvent) => handlers.onStatus?.(ev);
  const handleStopped = (ev: TrackingStoppedEvent) => handlers.onStopped?.(ev);

  if (handlers.onConnectionChange) {
    stateListeners.add(handlers.onConnectionChange);
    handlers.onConnectionChange(currentState);
  }

  if (s) {
    s.on('tracking:snapshot', handleSnap);
    s.on('tracking:location', handleLoc);
    s.on('tracking:status', handleStatus);
    s.on('tracking:stopped', handleStopped);
  }

  return () => {
    if (handlers.onConnectionChange) {
      stateListeners.delete(handlers.onConnectionChange);
    }
    if (s) {
      s.off('tracking:snapshot', handleSnap);
      s.off('tracking:location', handleLoc);
      s.off('tracking:status', handleStatus);
      s.off('tracking:stopped', handleStopped);
    }
  };
}

// ─── Hybrid Real-Time Chat Helpers ────────────────────────────────────────────

export async function joinChatRoom(
  conversationId: string
): Promise<AckEnvelope & { conversationId?: string }> {
  if (!conversationId) return { ok: false, error: 'CONVERSATION_REQUIRED' };
  activeChatRooms.add(conversationId);

  const s = ensureTrackingSocket();
  if (!s) {
    return { ok: false, error: 'NO_AUTH', message: 'Not authenticated' };
  }

  if (!s.connected) {
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(resolve, 4000);
      s.once('connect', () => {
        clearTimeout(timeout);
        resolve();
      });
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, error: 'TIMEOUT' });
      }
    }, 5000);

    s.emit('chat:join', { conversationId }, (ack: AckEnvelope | undefined) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ack ?? { ok: false, error: 'NO_ACK' });
    });
  });
}

export function leaveChatRoom(conversationId: string): void {
  activeChatRooms.delete(conversationId);
  if (!socket?.connected || !conversationId) return;
  socket.emit('chat:leave', { conversationId });
}

export async function sendChatMessageOverSocket(payload: {
  conversationId: string;
  content: string;
  clientMessageId?: string;
}): Promise<{ ok: boolean; data?: ChatMessage; message?: string }> {
  const s = ensureTrackingSocket();
  if (!s || !s.connected) {
    return { ok: false, message: 'Socket disconnected' };
  }

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, message: 'Socket message acknowledgement timeout' });
      }
    }, 5000);

    s.emit(
      'chat:message',
      payload,
      (ack: (AckEnvelope & { data?: ChatMessage }) | undefined) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (ack?.ok && ack.data) {
          resolve({ ok: true, data: ack.data });
        } else {
          resolve({ ok: false, message: ack?.message || 'Socket send failed' });
        }
      }
    );
  });
}

export function emitChatDelivered(conversationId: string, messageId?: string): void {
  if (!socket?.connected || !conversationId) return;
  socket.emit('chat:delivered', { conversationId, ...(messageId ? { messageId } : {}) });
}

export function emitChatRead(conversationId: string): void {
  if (!socket?.connected || !conversationId) return;
  socket.emit('chat:read', { conversationId });
}

export function subscribeChatEvents(handlers: ChatEventHandlers): () => void {
  const s = ensureTrackingSocket();

  const handleMsg = (ev: ChatPushMessageEvent) => handlers.onMessage?.(ev);
  const handleStatus = (ev: ChatStatusPushEvent) => handlers.onStatus?.(ev);
  const handleConvUpdated = (ev: ChatPushMessageEvent) => handlers.onConversationUpdated?.(ev);

  if (handlers.onConnectionChange) {
    stateListeners.add(handlers.onConnectionChange);
    handlers.onConnectionChange(currentState);
  }
  if (handlers.onReconnect) {
    reconnectListeners.add(handlers.onReconnect);
  }

  if (s) {
    s.on('chat:message', handleMsg);
    s.on('chat:status', handleStatus);
    s.on('chat:conversation:updated', handleConvUpdated);
  }

  return () => {
    if (handlers.onConnectionChange) {
      stateListeners.delete(handlers.onConnectionChange);
    }
    if (handlers.onReconnect) {
      reconnectListeners.delete(handlers.onReconnect);
    }
    if (s) {
      s.off('chat:message', handleMsg);
      s.off('chat:status', handleStatus);
      s.off('chat:conversation:updated', handleConvUpdated);
    }
  };
}
