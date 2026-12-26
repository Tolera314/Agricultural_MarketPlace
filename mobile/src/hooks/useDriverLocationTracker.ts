import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import NetInfo from '@react-native-community/netinfo';
import { LocationConfig, QueuedLocationFix } from '../types';
import { unwrapResponse } from '../utils/format';
import { LatLngPoint, shouldAcceptGpsFix } from '../utils/location';
import { getAccessToken } from '../services/api';
import { loadSession } from '../services/storage';
import { locationApi } from '../services/locationApi';
import {
  enqueueOfflineLocation,
  flushOfflineLocations,
  getQueuedLocationCount,
} from '../services/locationQueue';
import {
  emitWorkerLocationOverSocket,
  ensureTrackingSocket,
  getSocketState,
  SocketConnectionState,
} from '../services/socketClient';

export const DRIVER_BACKGROUND_LOCATION_TASK = 'agrimarket-driver-bg-location';

interface BgTaskData {
  locations?: Location.LocationObject[];
}

// Register background task once at module evaluation time (required by Expo TaskManager).
if (Platform.OS !== 'web' && typeof TaskManager.defineTask === 'function') {
  try {
    if (!TaskManager.isTaskDefined(DRIVER_BACKGROUND_LOCATION_TASK)) {
      TaskManager.defineTask(DRIVER_BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
        if (error) return;
        const locations = (data as BgTaskData | undefined)?.locations;
        if (!locations || locations.length === 0) return;

        const latest = locations[locations.length - 1];
        const fix: QueuedLocationFix = {
          latitude: latest.coords.latitude,
          longitude: latest.coords.longitude,
          accuracy: latest.coords.accuracy ?? undefined,
          altitude: latest.coords.altitude ?? undefined,
          heading: latest.coords.heading ?? undefined,
          speed: latest.coords.speed ?? undefined,
          recordedAt: new Date(latest.timestamp || Date.now()).toISOString(),
          source: 'WORKER_TRACKING_BACKGROUND',
        };

        if (!getAccessToken()) {
          await loadSession().catch(() => null);
        }
        if (!getAccessToken()) {
          await enqueueOfflineLocation(fix);
          return;
        }

        try {
          await locationApi.updateLocation(fix);
        } catch {
          await enqueueOfflineLocation(fix);
        }
      });
    }
  } catch {
    // Graceful no-op in mocked or headless test runtimes.
  }
}

export interface UseDriverTrackerOptions {
  enabled?: boolean;
  deliveryJobId?: string;
  shipmentId?: string;
}

export function useDriverLocationTracker(options: UseDriverTrackerOptions = {}) {
  const { enabled = false, deliveryJobId, shipmentId } = options;

  const [isStreaming, setIsStreaming] = useState(false);
  const [backgroundEnabled, setBackgroundEnabled] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [socketState, setSocketState] = useState<SocketConnectionState>(() => getSocketState());
  const [lastCoords, setLastCoords] = useState<LatLngPoint | null>(null);
  const [lastAccuracy, setLastAccuracy] = useState<number | null>(null);
  const [lastSentAt, setLastSentAt] = useState<string | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const [isOffline, setIsOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const configRef = useRef<LocationConfig>({
    updateIntervalMs: 5000,
    minMovementMeters: 10,
    maxAccuracyMeters: 80,
    staleThresholdSeconds: 60,
    defaultSearchRadiusKm: 5,
    maxSearchRadiusKm: 20,
  });
  const lastAcceptedFixRef = useRef<(LatLngPoint & { recordedAtMs: number }) | null>(null);
  const watchSubRef = useRef<Location.LocationSubscription | null>(null);

  // Sync queued offline count on mount & connectivity changes.
  useEffect(() => {
    let active = true;
    getQueuedLocationCount()
      .then((n) => {
        if (active) setQueuedCount(n);
      })
      .catch(() => {});

    const unsubscribeNet = NetInfo.addEventListener((state) => {
      const offline = state.isConnected === false || state.isInternetReachable === false;
      if (active) setIsOffline(offline);
      if (!offline && getAccessToken()) {
        flushOfflineLocations()
          .then((res) => {
            if (active) setQueuedCount(res.remaining);
          })
          .catch(() => {});
      }
    });

    return () => {
      active = false;
      unsubscribeNet();
    };
  }, []);

  // Load authoritative telemetry intervals from backend `/api/locations/me`.
  useEffect(() => {
    let active = true;
    locationApi
      .getMyLocationState()
      .then((res) => {
        if (!active) return;
        const payload = unwrapResponse<{ config?: LocationConfig }>(res);
        if (payload?.config) {
          configRef.current = payload.config;
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const transmitFix = useCallback(
    async (loc: Location.LocationObject, bypassThrottle = false) => {
      const nowMs = Date.now();
      const cfg = configRef.current;

      if (!bypassThrottle) {
        const verdict = shouldAcceptGpsFix(
          { latitude: loc.coords.latitude, longitude: loc.coords.longitude },
          {
            lastFix: lastAcceptedFixRef.current,
            nowMs,
            accuracyMeters: loc.coords.accuracy,
            maxAccuracyMeters: cfg.maxAccuracyMeters,
            minMovementMeters: cfg.minMovementMeters,
            minIntervalMs: cfg.updateIntervalMs,
          }
        );
        if (!verdict.accepted) return;
      }

      const recordedAt = new Date(loc.timestamp || nowMs).toISOString();
      const point: LatLngPoint = {
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
      };
      lastAcceptedFixRef.current = { ...point, recordedAtMs: nowMs };
      setLastCoords(point);
      setLastAccuracy(loc.coords.accuracy ?? null);

      const fix: QueuedLocationFix = {
        ...point,
        accuracy: loc.coords.accuracy ?? undefined,
        altitude: loc.coords.altitude ?? undefined,
        heading: loc.coords.heading ?? undefined,
        speed: loc.coords.speed ?? undefined,
        recordedAt,
        deliveryJobId,
        shipmentId,
        source: 'WORKER_TRACKING',
      };

      const sentSocket = await emitWorkerLocationOverSocket(fix);
      if (sentSocket) {
        setSocketState('connected');
        setLastSentAt(recordedAt);
        setError(null);
        return;
      }

      try {
        await locationApi.updateLocation(fix);
        setLastSentAt(recordedAt);
        setError(null);
        // Also opportunistically drain any buffered offline fixes after HTTP succeeds.
        const drained = await flushOfflineLocations();
        setQueuedCount(drained.remaining);
      } catch {
        const nextCount = await enqueueOfflineLocation(fix);
        setQueuedCount(nextCount);
        setError('Offline — buffering GPS updates until connection recovers.');
      }
    },
    [deliveryJobId, shipmentId]
  );

  const teardownSubscriptions = useCallback(async () => {
    watchSubRef.current?.remove();
    watchSubRef.current = null;
    if (Platform.OS !== 'web') {
      try {
        const running = await Location.hasStartedLocationUpdatesAsync(DRIVER_BACKGROUND_LOCATION_TASK);
        if (running) {
          await Location.stopLocationUpdatesAsync(DRIVER_BACKGROUND_LOCATION_TASK);
        }
      } catch {
        // Ignore if not running.
      }
    }
  }, []);

  const stopStreaming = useCallback(async () => {
    await teardownSubscriptions();
    setBackgroundEnabled(false);
    setIsStreaming(false);
  }, [teardownSubscriptions]);

  const startStreaming = useCallback(async () => {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (fg.status !== 'granted') {
      setPermissionStatus('denied');
      setError('Location permission denied. Enable GPS to share live route progress.');
      return false;
    }
    setError(null);
    setPermissionStatus('granted');

    const sock = ensureTrackingSocket();
    setSocketState(sock?.connected ? 'connected' : getSocketState());

    const cfg = configRef.current;
    watchSubRef.current?.remove();
    watchSubRef.current = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: cfg.updateIntervalMs,
        distanceInterval: Math.max(5, Math.min(cfg.minMovementMeters, 20)),
      },
      (loc) => {
        void transmitFix(loc, false);
      }
    );

    // Optional background updates on native mobile while delivery is active.
    if (Platform.OS !== 'web') {
      try {
        const bg = await Location.requestBackgroundPermissionsAsync();
        if (bg.status === 'granted') {
          await Location.startLocationUpdatesAsync(DRIVER_BACKGROUND_LOCATION_TASK, {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: Math.max(cfg.updateIntervalMs, 8000),
            distanceInterval: Math.max(cfg.minMovementMeters, 15),
            foregroundService: {
              notificationTitle: 'AgriMarket Active Delivery',
              notificationBody: 'Sharing live delivery location with dispatch and customer.',
              notificationColor: '#075C3B',
            },
            pausesUpdatesAutomatically: false,
          });
          setBackgroundEnabled(true);
        } else {
          setBackgroundEnabled(false);
        }
      } catch {
        setBackgroundEnabled(false);
      }
    }

    setIsStreaming(true);
    try {
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      await transmitFix(current, true);
    } catch {
      // Wait for watch callback if initial single reading fails.
    }
    return true;
  }, [transmitFix]);

  const captureAndSendNow = useCallback(async () => {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (fg.status !== 'granted') {
      setPermissionStatus('denied');
      throw new Error('Location permission is needed to share your position.');
    }
    setPermissionStatus('granted');
    const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    await transmitFix(loc, true);
    return loc;
  }, [transmitFix]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    Location.requestForegroundPermissionsAsync()
      .then((fg) => {
        if (!active || fg.status !== 'granted') {
          if (active) {
            setPermissionStatus('denied');
            setError('Location permission denied. Enable GPS to share live route progress.');
          }
          return null;
        }
        return startStreaming();
      })
      .catch(() => {});

    return () => {
      active = false;
      void teardownSubscriptions();
    };
  }, [enabled, startStreaming, teardownSubscriptions]);

  return {
    isStreaming: enabled ? isStreaming : false,
    backgroundEnabled: enabled ? backgroundEnabled : false,
    permissionStatus,
    socketState,
    lastCoords,
    lastAccuracy,
    lastSentAt,
    queuedCount,
    isOffline,
    error,
    startStreaming,
    stopStreaming,
    captureAndSendNow,
  };
}
