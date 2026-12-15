'use client';

import { useState, useCallback, useEffect, useRef } from 'react';

export interface GeolocationCoordinates {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude: number | null;
  heading: number | null;
  speed: number | null;
  timestamp: number;
}

export interface GeolocationErrorState {
  code: string;
  message: string;
  userFriendlyMessage: string;
}

export type GeolocationStatus =
  | 'idle'
  | 'requesting'
  | 'watching'
  | 'success'
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'error';

export type BrowserPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported' | 'unknown';

const DEFAULT_GEO_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 15000,
  maximumAge: 15000,
};

const EARTH_RADIUS_M = 6_371_000;

export function calculateHaversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function mapPositionToCoords(pos: GeolocationPosition): GeolocationCoordinates {
  return {
    latitude: Number(pos.coords.latitude.toFixed(6)),
    longitude: Number(pos.coords.longitude.toFixed(6)),
    accuracy: Math.round(pos.coords.accuracy || 0),
    altitude: pos.coords.altitude,
    heading: pos.coords.heading,
    speed: pos.coords.speed,
    timestamp: pos.timestamp || Date.now(),
  };
}

function mapGeolocationError(geoErr: GeolocationPositionError): {
  status: GeolocationStatus;
  errorState: GeolocationErrorState;
} {
  let statusCode: GeolocationStatus = 'error';
  let userFriendly = 'Unable to retrieve your current location.';

  switch (geoErr.code) {
    case geoErr.PERMISSION_DENIED:
      statusCode = 'denied';
      userFriendly =
        'Location permission was denied. Click the lock / site permissions icon in your browser address bar and select "Allow" for Location.';
      break;
    case geoErr.POSITION_UNAVAILABLE:
      statusCode = 'unavailable';
      userFriendly =
        'GPS location information is currently unavailable. Please verify that device location/GPS is switched on.';
      break;
    case geoErr.TIMEOUT:
      statusCode = 'timeout';
      userFriendly =
        'Location request timed out while waiting for a GPS signal. Please try again.';
      break;
  }

  return {
    status: statusCode,
    errorState: {
      code: statusCode.toUpperCase(),
      message: geoErr.message,
      userFriendlyMessage: userFriendly,
    },
  };
}

export const WEB_BACKGROUND_TRACKING_NOTICE =
  'Continuous GPS tracking works while this web app tab stays open in the foreground. Web browsers may pause GPS updates when the screen locks or the tab is backgrounded.';

/**
 * Browser-first geolocation hook supporting one-shot fixes, Permissions API inspection,
 * continuous foreground `watchPosition` streaming with movement/interval throttling,
 * and clean abstraction toward future React Native background location providers.
 */
export function useGeolocation() {
  const isSupported = typeof window !== 'undefined' && 'geolocation' in navigator;

  const [status, setStatus] = useState<GeolocationStatus>('idle');
  const [permissionState, setPermissionState] = useState<BrowserPermissionState>(
    isSupported ? 'unknown' : 'unsupported'
  );
  const [coordinates, setCoordinates] = useState<GeolocationCoordinates | null>(null);
  const [error, setError] = useState<GeolocationErrorState | null>(null);
  const [isWatching, setIsWatching] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const lastEmittedRef = useRef<{ coords: GeolocationCoordinates; sentAt: number } | null>(null);

  useEffect(() => {
    if (!isSupported || !navigator.permissions?.query) return;
    let mounted = true;
    let permStatus: PermissionStatus | null = null;

    navigator.permissions
      .query({ name: 'geolocation' })
      .then((res) => {
        if (!mounted) return;
        permStatus = res;
        setPermissionState(res.state as BrowserPermissionState);
        res.onchange = () => {
          if (!mounted) return;
          setPermissionState(res.state as BrowserPermissionState);
          if (res.state === 'denied') {
            setStatus('denied');
          }
        };
      })
      .catch(() => {
        // Browsers like Safari may not expose geolocation in Permissions API
      });

    return () => {
      mounted = false;
      if (permStatus) permStatus.onchange = null;
    };
  }, [isSupported]);

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null && isSupported) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsWatching(false);
    setStatus((prev) => (prev === 'watching' ? (coordinates ? 'success' : 'idle') : prev));
  }, [isSupported, coordinates]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && isSupported) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [isSupported]);

  const requestLocation = useCallback(
    (options?: PositionOptions): Promise<GeolocationCoordinates> => {
      return new Promise((resolve, reject) => {
        if (!isSupported) {
          const errState: GeolocationErrorState = {
            code: 'GEOLOCATION_UNSUPPORTED',
            message: 'Geolocation is not supported by your current browser.',
            userFriendlyMessage: 'Your browser does not support GPS location detection.',
          };
          setStatus('error');
          setError(errState);
          reject(errState);
          return;
        }

        setStatus('requesting');
        setError(null);

        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const coords = mapPositionToCoords(pos);
            setCoordinates(coords);
            setStatus('success');
            setPermissionState('granted');
            setError(null);
            resolve(coords);
          },
          (geoErr) => {
            const mapped = mapGeolocationError(geoErr);
            if (mapped.status === 'denied') setPermissionState('denied');
            setStatus(mapped.status);
            setError(mapped.errorState);
            reject(mapped.errorState);
          },
          { ...DEFAULT_GEO_OPTIONS, ...options }
        );
      });
    },
    [isSupported]
  );

  const startWatch = useCallback(
    (
      onUpdate: (coords: GeolocationCoordinates) => void,
      watchConfig: {
        minIntervalMs?: number;
        minMovementMeters?: number;
        positionOptions?: PositionOptions;
      } = {}
    ) => {
      if (!isSupported) {
        setStatus('error');
        setError({
          code: 'GEOLOCATION_UNSUPPORTED',
          message: 'Geolocation is not supported by your browser.',
          userFriendlyMessage: 'Your browser does not support live GPS streaming.',
        });
        return;
      }

      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }

      const minIntervalMs = watchConfig.minIntervalMs ?? 5000;
      const minMovementMeters = watchConfig.minMovementMeters ?? 15;

      setIsWatching(true);
      setStatus('watching');
      setError(null);

      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const coords = mapPositionToCoords(pos);
          setCoordinates(coords);
          setPermissionState('granted');
          setError(null);

          const prev = lastEmittedRef.current;
          const now = Date.now();
          const movedMeters = prev
            ? calculateHaversineMeters(
                prev.coords.latitude,
                prev.coords.longitude,
                coords.latitude,
                coords.longitude
              )
            : Infinity;
          const elapsedMs = prev ? now - prev.sentAt : Infinity;

          if (!prev || (elapsedMs >= minIntervalMs && (movedMeters >= minMovementMeters || elapsedMs >= minIntervalMs * 2))) {
            lastEmittedRef.current = { coords, sentAt: now };
            onUpdate(coords);
          }
        },
        (geoErr) => {
          const mapped = mapGeolocationError(geoErr);
          if (mapped.status === 'denied') {
            setPermissionState('denied');
            stopWatch();
          }
          setError(mapped.errorState);
          setStatus(mapped.status);
        },
        { ...DEFAULT_GEO_OPTIONS, maximumAge: 5000, ...watchConfig.positionOptions }
      );
    },
    [isSupported, stopWatch]
  );

  const clear = useCallback(() => {
    stopWatch();
    lastEmittedRef.current = null;
    setStatus('idle');
    setCoordinates(null);
    setError(null);
  }, [stopWatch]);

  const retry = useCallback(() => {
    return requestLocation();
  }, [requestLocation]);

  return {
    status,
    permissionState,
    coordinates,
    error,
    isSupported,
    isWatching,
    isLoading: status === 'requesting',
    isSuccess: status === 'success' || status === 'watching',
    isDenied: status === 'denied' || permissionState === 'denied',
    backgroundTrackingNotice: WEB_BACKGROUND_TRACKING_NOTICE,
    requestLocation,
    startWatch,
    stopWatch,
    clear,
    retry,
  };
}
