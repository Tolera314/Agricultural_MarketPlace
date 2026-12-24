'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BrowserPermissionState,
  GeolocationCoordinates,
  GeolocationErrorState,
  GeolocationStatus,
} from './useGeolocation';

const GEO_CACHE_KEY = 'agrimarket_auto_geo_v1';
const GEO_CACHE_TTL_MS = 10 * 60 * 1000;

function readCachedCoords(): GeolocationCoordinates | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(GEO_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GeolocationCoordinates;
    if (
      typeof parsed?.latitude === 'number' &&
      typeof parsed?.longitude === 'number' &&
      Number.isFinite(parsed.latitude) &&
      Number.isFinite(parsed.longitude) &&
      typeof parsed.timestamp === 'number' &&
      Date.now() - parsed.timestamp <= GEO_CACHE_TTL_MS
    ) {
      return parsed;
    }
  } catch {
    // Ignore storage read failure
  }
  return null;
}

function writeCachedCoords(coords: GeolocationCoordinates) {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(coords));
  } catch {
    // Ignore quota failure
  }
}

export function clearAutoLocationCache() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(GEO_CACHE_KEY);
  } catch {
    // Ignore
  }
}

export function useAutoLocation() {
  const isSupported = typeof window !== 'undefined' && 'geolocation' in navigator;

  const [coords, setCoords] = useState<GeolocationCoordinates | null>(() => readCachedCoords());
  const [status, setStatus] = useState<GeolocationStatus>(() => (readCachedCoords() ? 'success' : 'idle'));
  const [permissionState, setPermissionState] = useState<BrowserPermissionState>(
    isSupported ? 'unknown' : 'unsupported'
  );
  const [error, setError] = useState<GeolocationErrorState | null>(null);
  const checkedRef = useRef(false);

  const captureCurrentPosition = useCallback((): Promise<GeolocationCoordinates> => {
    return new Promise((resolve, reject) => {
      if (!isSupported) {
        const errState: GeolocationErrorState = {
          code: 'GEOLOCATION_UNSUPPORTED',
          message: 'Geolocation is not supported in this browser.',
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
          const next: GeolocationCoordinates = {
            latitude: Number(pos.coords.latitude.toFixed(6)),
            longitude: Number(pos.coords.longitude.toFixed(6)),
            accuracy: Math.round(pos.coords.accuracy || 0),
            altitude: pos.coords.altitude,
            heading: pos.coords.heading,
            speed: pos.coords.speed,
            timestamp: pos.timestamp || Date.now(),
          };
          writeCachedCoords(next);
          setCoords(next);
          setStatus('success');
          setPermissionState('granted');
          setError(null);
          resolve(next);
        },
        (geoErr) => {
          const denied = geoErr.code === geoErr.PERMISSION_DENIED;
          const errState: GeolocationErrorState = {
            code: denied ? 'DENIED' : geoErr.code === geoErr.TIMEOUT ? 'TIMEOUT' : 'UNAVAILABLE',
            message: geoErr.message,
            userFriendlyMessage: denied
              ? 'Location permission is blocked. Click the lock / permissions icon in your browser address bar and select Allow for Location, then try again.'
              : 'Unable to acquire a GPS signal right now. Please ensure device location is enabled and try again.',
          };
          if (denied) setPermissionState('denied');
          setStatus(denied ? 'denied' : 'unavailable');
          setError(errState);
          reject(errState);
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
      );
    });
  }, [isSupported]);

  useEffect(() => {
    if (typeof window === 'undefined' || checkedRef.current) return;
    checkedRef.current = true;

    const cached = readCachedCoords();
    if (!isSupported) {
      setPermissionState('unsupported');
      return;
    }

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((res) => {
          setPermissionState(res.state as BrowserPermissionState);
          if (res.state === 'granted' && !cached) {
            void captureCurrentPosition().catch(() => {});
          }

          res.onchange = () => {
            setPermissionState(res.state as BrowserPermissionState);
            if (res.state === 'granted') {
              void captureCurrentPosition().catch(() => {});
            } else if (res.state === 'denied') {
              setStatus('denied');
            }
          };
        })
        .catch(() => {
          // Ignore browsers without permissions query support
        });
    }
  }, [captureCurrentPosition, isSupported]);

  const requestAndEnableLocation = useCallback(async () => {
    try {
      return await captureCurrentPosition();
    } catch {
      return null;
    }
  }, [captureCurrentPosition, showNearestOnAutoGrant]);

  return {
    coords,
    status,
    permissionState,
    error,
    isLocationEnabled: Boolean(coords) || permissionState === 'granted',
    requestAndEnableLocation,
  };
}
