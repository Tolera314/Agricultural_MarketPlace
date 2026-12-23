import { useCallback, useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { useAuth } from '../contexts/AuthContext';
import { locationApi } from '../services/locationApi';

export interface MobileCoords {
  latitude: number;
  longitude: number;
  accuracy?: number;
  timestamp: number;
}

export type MobileLocationPermissionState = 'unknown' | 'granted' | 'denied' | 'undetermined';

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedSessionCoords: MobileCoords | null = null;
let promptDismissedInSession = false;
let nearestPopupShownInSession = false;

export function resetMobileAutoLocationSession() {
  cachedSessionCoords = null;
  promptDismissedInSession = false;
  nearestPopupShownInSession = false;
}

export function useAutoLocationDiscovery(options?: {
  autoPromptIfDisabled?: boolean;
  showNearestOnAutoGrant?: boolean;
}) {
  const autoPromptIfDisabled = options?.autoPromptIfDisabled ?? true;
  const showNearestOnAutoGrant = options?.showNearestOnAutoGrant ?? true;
  const { user } = useAuth();

  const [gps, setGps] = useState<MobileCoords | null>(() => {
    if (cachedSessionCoords && Date.now() - cachedSessionCoords.timestamp <= CACHE_TTL_MS) {
      return cachedSessionCoords;
    }
    return null;
  });
  const [permissionStatus, setPermissionStatus] = useState<MobileLocationPermissionState>('unknown');
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [requesting, setRequesting] = useState(false);
  const [enablePromptOpen, setEnablePromptOpen] = useState(false);
  const [nearestPopupOpen, setNearestPopupOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const checkedRef = useRef(false);

  const syncWithServerIfSignedIn = useCallback(
    (coords: MobileCoords) => {
      if (!user) return;
      locationApi
        .updateLocation({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          recordedAt: new Date(coords.timestamp).toISOString(),
          source: 'MOBILE_DISCOVERY',
        })
        .catch(() => {});
    },
    [user]
  );

  const captureCurrentPosition = useCallback(
    async (openNearestAfter: boolean): Promise<MobileCoords | null> => {
      setRequesting(true);
      setErrorMessage(null);
      try {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const next: MobileCoords = {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy: pos.coords.accuracy != null ? Math.round(pos.coords.accuracy) : undefined,
          timestamp: pos.timestamp || Date.now(),
        };
        cachedSessionCoords = next;
        setGps(next);
        setPermissionStatus('granted');
        setEnablePromptOpen(false);
        syncWithServerIfSignedIn(next);
        if (openNearestAfter) {
          nearestPopupShownInSession = true;
          setNearestPopupOpen(true);
        }
        return next;
      } catch {
        setErrorMessage('Unable to detect your GPS signal right now. Please check device location settings.');
        return null;
      } finally {
        setRequesting(false);
      }
    },
    [syncWithServerIfSignedIn]
  );

  useEffect(() => {
    if (checkedRef.current) return;
    checkedRef.current = true;
    let active = true;

    Location.getForegroundPermissionsAsync()
      .then(async (perm) => {
        if (!active) return;
        setCanAskAgain(perm.canAskAgain !== false);
        if (perm.status === 'granted') {
          setPermissionStatus('granted');
          const hasFreshCache =
            cachedSessionCoords !== null && Date.now() - cachedSessionCoords.timestamp <= CACHE_TTL_MS;
          if (!hasFreshCache) {
            await captureCurrentPosition(showNearestOnAutoGrant && !nearestPopupShownInSession);
          } else {
            if (cachedSessionCoords) {
              setGps(cachedSessionCoords);
              syncWithServerIfSignedIn(cachedSessionCoords);
            }
            if (showNearestOnAutoGrant && !nearestPopupShownInSession) {
              nearestPopupShownInSession = true;
              setNearestPopupOpen(true);
            }
          }
        } else {
          setPermissionStatus(perm.status === 'denied' ? 'denied' : 'undetermined');
          if (autoPromptIfDisabled && !promptDismissedInSession) {
            setEnablePromptOpen(true);
          }
        }
      })
      .catch(() => {
        if (active && autoPromptIfDisabled && !promptDismissedInSession) {
          setEnablePromptOpen(true);
        }
      });

    return () => {
      active = false;
    };
  }, [autoPromptIfDisabled, captureCurrentPosition, showNearestOnAutoGrant, syncWithServerIfSignedIn]);

  const requestAndEnableLocation = useCallback(async (): Promise<MobileCoords | null> => {
    setRequesting(true);
    setErrorMessage(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      setCanAskAgain(perm.canAskAgain !== false);
      if (perm.status !== 'granted') {
        setPermissionStatus('denied');
        setErrorMessage(
          perm.canAskAgain === false
            ? 'Location access is turned off in device settings. Open Settings to allow AgriMarket location access.'
            : 'Location permission was declined. Enable GPS so we can find nearby farmers and fastest delivery.'
        );
        setEnablePromptOpen(true);
        setRequesting(false);
        return null;
      }
      setPermissionStatus('granted');
      return await captureCurrentPosition(true);
    } catch {
      setErrorMessage('Could not request location permission.');
      setEnablePromptOpen(true);
      setRequesting(false);
      return null;
    }
  }, [captureCurrentPosition]);

  const dismissEnablePrompt = useCallback(() => {
    promptDismissedInSession = true;
    setEnablePromptOpen(false);
  }, []);

  const closeNearestPopup = useCallback(() => {
    setNearestPopupOpen(false);
  }, []);

  const openNearestPopup = useCallback(() => {
    if (gps) {
      setNearestPopupOpen(true);
    } else {
      setEnablePromptOpen(true);
    }
  }, [gps]);

  return {
    gps,
    permissionStatus,
    canAskAgain,
    requesting,
    errorMessage,
    enablePromptOpen,
    nearestPopupOpen,
    requestAndEnableLocation,
    dismissEnablePrompt,
    closeNearestPopup,
    openNearestPopup,
  };
}
