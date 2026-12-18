import { io, type Socket } from 'socket.io-client';
import { LiveSocketLocationEvent, TrackingCoordinate } from '../types';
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

interface AckEnvelope {
  ok?: boolean;
  error?: string;
  message?: string;
}

export interface TrackingEventHandlers {
  onSnapshot?: (ev: TrackingSnapshotEvent) => void;
  onLocation?: (ev: LiveSocketLocationEvent) => void;
  onStatus?: (ev: TrackingStatusEvent) => void;
  onStopped?: (ev: TrackingStoppedEvent) => void;
  onConnectionChange?: (state: SocketConnectionState) => void;
}

let socket: Socket | null = null;
let socketToken: string | null = null;
let currentState: SocketConnectionState = 'disconnected';
let refreshingSocketAuth = false;
const stateListeners = new Set<(state: SocketConnectionState) => void>();
const activeRoomTargets = new Map<string, TrackingJoinTarget>();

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

export function disconnectSocket(): void {
  activeRoomTargets.clear();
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
  notifyState('connecting');

  socket = io(API_BASE_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 10_000,
  });

  socket.on('connect', () => {
    notifyState('connected');
    // Re-subscribe automatically to every active tracking room across reconnects.
    if (socket) {
      for (const target of activeRoomTargets.values()) {
        socket.emit('tracking:join', target);
      }
    }
  });

  socket.on('disconnect', () => {
    notifyState('disconnected');
  });

  socket.on('connect_error', async (err: Error) => {
    notifyState('reconnecting');
    const msg = String(err?.message || '').toUpperCase();
    const isAuthErr = msg.includes('TOKEN') || msg.includes('AUTH') || msg.includes('EXPIRED') || msg.includes('INVALID');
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
