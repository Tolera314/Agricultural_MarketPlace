import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '../utils/format';

export interface AsyncResourceState<T> {
  data: T | null;
  setData: React.Dispatch<React.SetStateAction<T | null>>;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  reload: () => void;
  refresh: () => void;
}

/**
 * Load an async resource with unmount cancellation and strict React Hooks compliance.
 * Callers should memoize `fetcher` with `useCallback` so changes re-trigger automatically.
 */
export function useAsyncResource<T>(
  fetcher: () => Promise<T>,
  fallbackError = 'Failed to load data.'
): AsyncResourceState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetcher()
      .then((result) => {
        if (!active) return;
        setData(result);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(getErrorMessage(err, fallbackError));
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setRefreshing(false);
      });

    return () => {
      active = false;
    };
  }, [fetcher, tick, fallbackError]);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    setTick((n) => n + 1);
  }, []);

  const refresh = useCallback(() => {
    setRefreshing(true);
    setError(null);
    setTick((n) => n + 1);
  }, []);

  return { data, setData, loading, refreshing, error, reload, refresh };
}
