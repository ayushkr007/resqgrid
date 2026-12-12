import { useCallback, useEffect, useRef, useState } from 'react';
import { browserStore, readCache, writeCache } from '../lib/storage';
import { ApiError } from './client';

export interface ApiState<T> {
  data: T | null;
  error: ApiError | Error | null;
  /** True only while there is nothing to show yet. */
  loading: boolean;
  /** Data came from the phone's saved copy, not a fresh response. */
  fromCache: boolean;
  /** When `data` was fetched (or saved, for cached data). */
  updatedAt: number | null;
  reload: () => void;
}

interface Options {
  /** Save the last good response under this key and show it while offline or loading. */
  cacheKey?: string;
  /** Re-fetch every N ms, only while the tab is visible. */
  pollMs?: number;
  /** Skip fetching (e.g. until a required id is known). */
  enabled?: boolean;
}

const store = browserStore('local');

/**
 * Small data hook (no extra library): loading / error / retry, an optional offline copy,
 * and optional polling that pauses while the tab is hidden.
 */
export function useApi<T>(fetcher: (signal: AbortSignal) => Promise<T>, deps: readonly unknown[], opts: Options = {}): ApiState<T> {
  const { cacheKey, pollMs, enabled = true } = opts;
  const cached = cacheKey ? readCache<T>(store, cacheKey) : null;
  const [state, setState] = useState<Omit<ApiState<T>, 'reload'>>({
    data: cached?.data ?? null,
    error: null,
    loading: enabled && !cached,
    fromCache: !!cached,
    updatedAt: cached?.at ?? null,
  });
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: s.data === null, error: null }));
    fetcherRef.current(ctrl.signal)
      .then((data) => {
        const at = Date.now();
        if (cacheKey) writeCache(store, cacheKey, data, at);
        setState({ data, error: null, loading: false, fromCache: false, updatedAt: at });
      })
      .catch((e: unknown) => {
        if ((e as Error)?.name === 'AbortError') return;
        setState((s) => ({ ...s, error: e as Error, loading: false, fromCache: s.data !== null && s.fromCache }));
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, enabled, cacheKey]);

  useEffect(() => {
    if (!pollMs || !enabled) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') setTick((n) => n + 1);
    }, pollMs);
    const onVisible = () => { if (document.visibilityState === 'visible') setTick((n) => n + 1); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [pollMs, enabled]);

  return { ...state, reload };
}

/** A user-facing message for an API error (falls back to a translated generic message). */
export function errorMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiError && e.code !== 'SERVER' && e.code !== 'NETWORK') return e.message;
  return fallback;
}
