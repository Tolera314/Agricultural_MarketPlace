import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { useAuth } from '../contexts/AuthContext';
import { locationApi } from '../services/locationApi';
import {
  getFreshCachedMobileCoords,
  resetMobileAutoLocationSession,
  setCachedMobileCoords,
  type MobileCoords,
} from '../services/autoLocationSession';

const LOCATION_SYNC_OPT_IN_KEY = 'agrimarket_location_server_sync_opt_in';

export type { MobileCoords };

export type MobileLocationPermissionState = 'unknown' | 'granted' | 'denied' | 'undetermined';

export { resetMobileAutoLocationSession };

export async function isLocationServerSyncOptedIn(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(LOCATION_SYNC_OPT_IN_KEY)) === 'true';
  } catch {
    return false;
  }
}

export async function setLocationServerSyncOptIn(enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCATION_SYNC_OPT_IN_KEY, enabled ? 'true' : 'false');
  } catch {
    // Best-effort consent preference persistence
  }
}

export function useAutoLocationDiscovery() {
  const { user } = useAuth();

  const [gps, setGps] = useState<MobileCoords | null>(() => getFreshCachedMobileCoords());
  const [permissionStatus, setPermissionStatus] = useState<MobileLocationPermissionState>('unknown');
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [requesting, setRequesting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const checkedRef = useRef(false);

  const syncWithServerIfSignedIn = useCallback(
    async (coords: MobileCoords, explicitUserAction = false) => {
      if (!user) return;
      // MOB-SEC-001: Passive foreground discovery must never silently upload coordinates unless
      // the user explicitly triggered location sync or opted in to server location storage.
      const optedIn = explicitUserAction || (await isLocationServerSyncOptedIn());
      if (!optedIn) return;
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
    async (explicitUserAction = false): Promise<MobileCoords | null> => {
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
        setCachedMobileCoords(next);
        setGps(next);
        setPermissionStatus('granted');
        void syncWithServerIfSignedIn(next, explicitUserAction);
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
          const cached = getFreshCachedMobileCoords();
          if (!cached) {
            await captureCurrentPosition();
          } else {
            setGps(cached);
            syncWithServerIfSignedIn(cached);
          }
        } else {
          setPermissionStatus(perm.status === 'denied' ? 'denied' : 'undetermined');
        }
      })
      .catch(() => {
        // Silent no-op when location permission cannot be queried automatically.
      });

    return () => {
      active = false;
    };
  }, [captureCurrentPosition, syncWithServerIfSignedIn]);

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
        setRequesting(false);
        return null;
      }
      setPermissionStatus('granted');
      await setLocationServerSyncOptIn(true);
      return await captureCurrentPosition(true);
    } catch {
      setErrorMessage('Could not request location permission.');
      setRequesting(false);
      return null;
    }
  }, [captureCurrentPosition]);

  return {
    gps,
    permissionStatus,
    canAskAgain,
    requesting,
    errorMessage,
    requestAndEnableLocation,
  };
}
