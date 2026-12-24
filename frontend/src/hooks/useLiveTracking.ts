'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { getApiBaseUrl } from '@/lib/apiConfig';
import { getAccessToken } from '@/lib/auth';
import {
  locationApi,
  type DeliveryTrackingPayload,
} from '@/lib/locationApi';
import {
  enqueueGpsFix,
  flushGpsQueue,
  getGpsQueue,
} from '@/lib/offlineQueue';
import { useGeolocation, type GeolocationCoordinates } from './useGeolocation';

export type SocketConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export type FreshnessLevel = 'LIVE' | 'RECENT' | 'STALE' | 'UNAVAILABLE';

export function computeClientFreshness(
  recordedAt: string | Date | null | undefined,
  staleThresholdSeconds = 60
): { ageSeconds: number | null; isStale: boolean; freshness: FreshnessLevel } {
  if (!recordedAt) {
    return { ageSeconds: null, isStale: true, freshness: 'UNAVAILABLE' };
  }
  const ts = typeof recordedAt === 'string' ? new Date(recordedAt).getTime() : recordedAt.getTime();
  if (!Number.isFinite(ts)) {
    return { ageSeconds: null, isStale: true, freshness: 'UNAVAILABLE' };
  }
  const ageSeconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const isStale = ageSeconds > staleThresholdSeconds;
  const freshness: FreshnessLevel =
    ageSeconds <= 15 ? 'LIVE' : !isStale ? 'RECENT' : 'STALE';
  return { ageSeconds, isStale, freshness };
}

/**
 * Consumer hook for real-time delivery tracking via Socket.IO + REST snapshot recovery.
 * Joins an authorized delivery room, streams live worker marker movement, computes continuous
 * client-side freshness/staleness ticks, handles offline reconnects, and stops cleanly on completion.
 */
export function useLiveTracking(options: {
  targetId?: string | null;
  enabled?: boolean;
  fallbackPollMs?: number;
  staleThresholdSeconds?: number;
}) {
  const {
    targetId,
    enabled = true,
    fallbackPollMs = 15000,
    staleThresholdSeconds = 60,
  } = options;

  const [snapshot, setSnapshot] = useState<DeliveryTrackingPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [socketState, setSocketState] = useState<SocketConnectionState>('idle');
  const [trackingStoppedReason, setTrackingStoppedReason] = useState<string | null>(null);
  const [freshnessState, setFreshnessState] = useState<{
    ageSeconds: number | null;
    isStale: boolean;
    freshness: FreshnessLevel;
  }>({ ageSeconds: null, isStale: true, freshness: 'UNAVAILABLE' });

  const socketRef = useRef<Socket | null>(null);
  const hasSnapshotRef = useRef(false);

  const fetchSnapshot = useCallback(async () => {
    if (!targetId || !enabled) return;
    if (!hasSnapshotRef.current) setLoading(true);
    try {
      const data = await locationApi.getDeliveryTracking(targetId);
      hasSnapshotRef.current = true;
      setSnapshot(data);
      setError(null);
      if (data.trackingStopped) {
        setTrackingStoppedReason(data.deliveryStatus);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load delivery tracking.');
    } finally {
      setLoading(false);
    }
  }, [targetId, enabled]);

  // Initial HTTP recovery load
  useEffect(() => {
    if (!targetId || !enabled) {
      hasSnapshotRef.current = false;
      setSnapshot(null);
      setSocketState('idle');
      return;
    }
    fetchSnapshot();
  }, [targetId, enabled, fetchSnapshot]);

  // Socket.IO real-time room connection
  useEffect(() => {
    if (!targetId || !enabled || typeof window === 'undefined') return;

    const baseUrl = getApiBaseUrl();
    setSocketState('connecting');

    const socket = io(baseUrl, {
      auth: (cb) => {
        const liveToken = getAccessToken();
        cb(liveToken ? { token: liveToken } : {});
      },
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 10000,
    });

    socketRef.current = socket;

    const joinRoom = () => {
      socket.emit('tracking:join', { deliveryId: targetId }, (ack: any) => {
        if (ack && !ack.ok && ack.message) {
          setError(ack.message);
        }
      });
    };

    socket.on('connect', () => {
      setSocketState('connected');
      joinRoom();
    });

    socket.io.on('reconnect_attempt', () => {
      setSocketState('reconnecting');
    });

    socket.on('disconnect', () => {
      setSocketState('disconnected');
    });

    socket.on('connect_error', () => {
      setSocketState('error');
    });

    socket.on('tracking:snapshot', (snap: any) => {
      setSnapshot((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          deliveryStatus: snap.status ?? prev.deliveryStatus,
          trackingActive: Boolean(snap.trackingActive),
          trackingStopped: !snap.trackingActive,
          workerLocation: snap.currentLocation
            ? { ...snap.currentLocation }
            : prev.workerLocation,
        };
      });
    });

    socket.on('tracking:location', (loc: any) => {
      setSnapshot((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          trackingActive: true,
          trackingStopped: false,
          workerLocation: {
            latitude: Number(loc.latitude),
            longitude: Number(loc.longitude),
            accuracy: loc.accuracy ?? null,
            heading: loc.heading ?? null,
            speed: loc.speed ?? null,
            recordedAt: loc.recordedAt,
            locationAgeSeconds: loc.locationAgeSeconds ?? 0,
            isStale: Boolean(loc.isStale),
            isLocationRecent: loc.isLocationRecent ?? true,
            staleThresholdSeconds: loc.staleThresholdSeconds ?? staleThresholdSeconds,
            maxAgeSecondsThreshold: loc.maxAgeSecondsThreshold ?? 300,
            stalenessStatus: loc.stalenessStatus ?? 'RECENT',
            freshness: loc.freshness ?? 'LIVE',
          },
        };
      });
    });

    socket.on('tracking:status', (evt: any) => {
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              deliveryStatus: evt.status ?? prev.deliveryStatus,
              trackingActive: Boolean(evt.trackingActive),
              trackingStopped: !evt.trackingActive,
            }
          : prev
      );
      fetchSnapshot();
    });

    socket.on('tracking:stopped', (evt: any) => {
      setTrackingStoppedReason(evt?.reason || evt?.status || 'COMPLETED');
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              deliveryStatus: evt?.status ?? prev.deliveryStatus,
              trackingActive: false,
              trackingStopped: true,
              workerLocation: null,
            }
          : prev
      );
      socket.disconnect();
      setSocketState('disconnected');
    });

    return () => {
      socket.emit('tracking:leave', { deliveryId: targetId });
      socket.disconnect();
      socketRef.current = null;
      setSocketState('idle');
    };
  }, [targetId, enabled, staleThresholdSeconds]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fallback polling only while active & socket is neither connected nor actively handshaking
  useEffect(() => {
    if (
      !targetId ||
      !enabled ||
      socketState === 'connected' ||
      socketState === 'connecting' ||
      snapshot?.trackingStopped
    ) {
      return;
    }
    const timer = setInterval(() => {
      fetchSnapshot();
    }, fallbackPollMs);
    return () => clearInterval(timer);
  }, [targetId, enabled, socketState, snapshot?.trackingStopped, fallbackPollMs, fetchSnapshot]);

  // Continuous 5s staleness ticker so disconnected workers never appear artificially LIVE
  useEffect(() => {
    const recompute = () => {
      if (!snapshot?.trackingActive) {
        setFreshnessState({ ageSeconds: null, isStale: false, freshness: 'UNAVAILABLE' });
        return;
      }
      setFreshnessState(
        computeClientFreshness(snapshot.workerLocation?.recordedAt, staleThresholdSeconds)
      );
    };
    recompute();
    const timer = setInterval(recompute, 5000);
    return () => clearInterval(timer);
  }, [snapshot?.trackingActive, snapshot?.workerLocation?.recordedAt, staleThresholdSeconds]);

  return {
    tracking: snapshot,
    loading,
    error,
    socketState,
    isSocketLive: socketState === 'connected' && Boolean(snapshot?.trackingActive) && !freshnessState.isStale,
    trackingStoppedReason,
    freshness: freshnessState,
    refresh: fetchSnapshot,
  };
}

/**
 * Delivery worker live broadcast hook: streams watchPosition updates via Socket.IO
 * (or HTTP fallback), buffers fixes offline when disconnected, and batch-syncs on reconnect.
 */
export function useWorkerLocationBroadcast(options: {
  enabled: boolean;
  deliveryJobId?: string;
  shipmentId?: string;
  updateIntervalMs?: number;
  minMovementMeters?: number;
  onBroadcastSuccess?: (coords: GeolocationCoordinates) => void;
}) {
  const {
    enabled,
    deliveryJobId,
    shipmentId,
    updateIntervalMs = 5000,
    minMovementMeters = 15,
    onBroadcastSuccess,
  } = options;

  const geo = useGeolocation();
  const [socketState, setSocketState] = useState<SocketConnectionState>('idle');
  const [queuedFixesCount, setQueuedFixesCount] = useState<number>(() =>
    typeof window !== 'undefined' ? getGpsQueue().length : 0
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [broadcastError, setBroadcastError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const syncQueueLen = () => setQueuedFixesCount(getGpsQueue().length);
    window.addEventListener('agrimarket:gps-queue-changed', syncQueueLen);
    return () => window.removeEventListener('agrimarket:gps-queue-changed', syncQueueLen);
  }, []);

  // Connect worker Socket.IO stream while enabled
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setSocketState('idle');
      return;
    }

    const token = getAccessToken();
    const socket = io(getApiBaseUrl(), {
      auth: token ? { token } : undefined,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    socketRef.current = socket;
    setSocketState('connecting');

    socket.on('connect', () => {
      setSocketState('connected');
      setBroadcastError(null);
      const pending = getGpsQueue();
      if (pending.length > 0) {
        flushGpsQueue()
          .then(() => setQueuedFixesCount(getGpsQueue().length))
          .catch(() => undefined);
      }
    });
    socket.on('disconnect', () => setSocketState('disconnected'));
    socket.io.on('reconnect_attempt', () => setSocketState('reconnecting'));
    socket.on('connect_error', () => setSocketState('error'));

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setSocketState('idle');
    };
  }, [enabled]);

  // Watch browser GPS & emit via Socket.IO -> HTTP fallback -> offline queue
  useEffect(() => {
    if (!enabled) {
      geo.stopWatch();
      return;
    }

    geo.startWatch(
      async (coords) => {
        const payload = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          altitude: coords.altitude,
          heading: coords.heading,
          speed: coords.speed,
          recordedAt: new Date(coords.timestamp).toISOString(),
          deliveryJobId,
          shipmentId,
          source: 'WORKER_TRACKING',
          strictAccuracy: true,
        };

        const activeSocket = socketRef.current;
        if (activeSocket && activeSocket.connected) {
          activeSocket.emit('worker:location', payload, (ack: any) => {
            if (ack?.ok) {
              setLastSyncedAt(new Date().toISOString());
              setBroadcastError(null);
              onBroadcastSuccess?.(coords);
            } else if (ack?.message) {
              setBroadcastError(ack.message);
            }
          });
          return;
        }

        // Offline or socket reconnecting: try HTTP if navigator.onLine else queue
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const next = enqueueGpsFix(payload);
          setQueuedFixesCount(next.length);
          return;
        }

        try {
          await locationApi.updateLiveLocation(payload);
          setLastSyncedAt(new Date().toISOString());
          setBroadcastError(null);
          onBroadcastSuccess?.(coords);
        } catch (err: any) {
          if (!err?.status || err?.status === 0) {
            const next = enqueueGpsFix(payload);
            setQueuedFixesCount(next.length);
          } else {
            setBroadcastError(err.message || 'GPS validation rejected');
          }
        }
      },
      { minIntervalMs: updateIntervalMs, minMovementMeters }
    );

    return () => {
      geo.stopWatch();
    };
  }, [enabled, deliveryJobId, shipmentId, updateIntervalMs, minMovementMeters]); // eslint-disable-line react-hooks/exhaustive-deps

  const manualFlushQueue = useCallback(async () => {
    const res = await flushGpsQueue();
    setQueuedFixesCount(res.remaining);
    return res;
  }, []);

  return {
    ...geo,
    socketState,
    queuedFixesCount,
    lastSyncedAt,
    broadcastError,
    manualFlushQueue,
  };
}
