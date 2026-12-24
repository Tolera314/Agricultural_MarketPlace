import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from 'expo-router';
import { getErrorMessage } from '../utils/format';

export interface AsyncResourceOptions {
  revalidateOnFocus?: boolean;
  revalidateOnReconnect?: boolean;
  keepPreviousData?: boolean;
  /** Minimum elapsed milliseconds before tab refocus triggers a silent background reload (prevents focus refetch bursts). */
  focusMinIntervalMs?: number;
}

export interface AsyncResourceState<T> {
  data: T | null;
  setData: React.Dispatch<React.SetStateAction<T | null>>;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  isStale: boolean;
  lastUpdatedAt: number | null;
  reload: () => void;
  refresh: () => void;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

/**
 * Load an async resource with AbortController cancellation, optional focus/reconnect
 * revalidation, and strict React Hooks compliance.
 * Callers should memoize `fetcher` with `useCallback` so changes re-trigger automatically.
 */
export function useAsyncResource<T>(
  fetcher: (ctx?: { signal?: AbortSignal }) => Promise<T>,
  fallbackError = 'Failed to load data.',
  options: AsyncResourceOptions = {}
): AsyncResourceState<T> {
  const {
    revalidateOnFocus = true,
    revalidateOnReconnect = true,
    keepPreviousData = true,
    focusMinIntervalMs = 15_000,
  } = options;

  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  const hasMountedOnceRef = useRef(false);
  const hasDataRef = useRef(false);
  const isOfflineRef = useRef(false);
  const lastUpdatedAtRef = useRef<number | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    hasDataRef.current = data !== null;
  }, [data]);

  useEffect(() => {
    lastUpdatedAtRef.current = lastUpdatedAt;
  }, [lastUpdatedAt]);

  useEffect(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    let active = true;

    fetcher({ signal: controller.signal })
      .then((result) => {
        if (!active || controller.signal.aborted) return;
        setData(result);
        setError(null);
        setIsStale(false);
        setLastUpdatedAt(Date.now());
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted || isAbortError(err)) return;
        setError(getErrorMessage(err, fallbackError));
        if (hasDataRef.current && keepPreviousData) {
          setIsStale(true);
        }
      })
      .finally(() => {
        if (!active || controller.signal.aborted) return;
        setLoading(false);
        setRefreshing(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [fetcher, tick, fallbackError, keepPreviousData]);

  const reload = useCallback(() => {
    if (!hasDataRef.current) setLoading(true);
    else setRefreshing(true);
    setError(null);
    setTick((n) => n + 1);
  }, []);

  const refresh = useCallback(() => {
    setRefreshing(true);
    setError(null);
    setTick((n) => n + 1);
  }, []);

  // Revalidate quietly when returning to this screen after initial mount (respecting focus cooldown).
  useFocusEffect(
    useCallback(() => {
      if (!revalidateOnFocus) return;
      if (!hasMountedOnceRef.current) {
        hasMountedOnceRef.current = true;
        return;
      }
      if (isOfflineRef.current) return;
      const last = lastUpdatedAtRef.current ?? 0;
      if (focusMinIntervalMs > 0 && Date.now() - last < focusMinIntervalMs) {
        return;
      }
      setTick((n) => n + 1);
    }, [revalidateOnFocus, focusMinIntervalMs])
  );

  // Revalidate when connectivity recovers after an offline period or when returning to foreground.
  useEffect(() => {
    if (!revalidateOnReconnect) return;
    let unsubNet: (() => void) | undefined;
    if (typeof NetInfo?.addEventListener === 'function') {
      unsubNet = NetInfo.addEventListener((state) => {
        const nextOffline = state.isConnected === false || state.isInternetReachable === false;
        const wasOffline = isOfflineRef.current;
        isOfflineRef.current = nextOffline;
        if (wasOffline && !nextOffline) {
          setTick((n) => n + 1);
        }
      });
    }

    let appSub: { remove: () => void } | undefined;
    if (typeof AppState?.addEventListener === 'function') {
      let lastAppState: string = AppState.currentState || 'active';
      appSub = AppState.addEventListener('change', (nextState) => {
        if (lastAppState !== 'active' && nextState === 'active' && !isOfflineRef.current) {
          const last = lastUpdatedAtRef.current ?? 0;
          if (focusMinIntervalMs <= 0 || Date.now() - last >= Math.min(10_000, focusMinIntervalMs)) {
            setTick((n) => n + 1);
          }
        }
        lastAppState = nextState;
      });
    }

    return () => {
      unsubNet?.();
      appSub?.remove?.();
    };
  }, [revalidateOnReconnect, focusMinIntervalMs]);

  return { data, setData, loading, refreshing, error, isStale, lastUpdatedAt, reload, refresh };
}
