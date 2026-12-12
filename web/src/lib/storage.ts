/** A key-value store. localStorage in the app; a Map in tests. All access is failure-safe. */
export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function browserStore(kind: 'local' | 'session' = 'local'): KV {
  const get = (): Storage | null => {
    try {
      return kind === 'local' ? globalThis.localStorage ?? null : globalThis.sessionStorage ?? null;
    } catch {
      return null;
    }
  };
  return {
    getItem: (k) => { try { return get()?.getItem(k) ?? null; } catch { return null; } },
    setItem: (k, v) => { try { get()?.setItem(k, v); } catch { /* full or blocked */ } },
    removeItem: (k) => { try { get()?.removeItem(k); } catch { /* blocked */ } },
  };
}

export function readJson<T>(store: KV, key: string): T | null {
  const raw = store.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export const writeJson = (store: KV, key: string, value: unknown): void => store.setItem(key, JSON.stringify(value));

// ── acknowledgement state: "Received ✓ HH:MM" must survive reloads ──────────────
const ACK_KEY = 'resqgrid-acks';
type AckMap = Record<string, { at: number; clientId: string }>;

/** When this phone acknowledged the alert, or null. */
export function getAck(store: KV, alertId: string): { at: number; clientId: string } | null {
  return readJson<AckMap>(store, ACK_KEY)?.[alertId] ?? null;
}

/** Remembers an acknowledgement on this phone (keeps the newest 20 alerts). */
export function saveAck(store: KV, alertId: string, at: number, clientId: string): void {
  const map = readJson<AckMap>(store, ACK_KEY) ?? {};
  map[alertId] = { at, clientId };
  const trimmed = Object.fromEntries(Object.entries(map).sort((a, b) => b[1].at - a[1].at).slice(0, 20));
  writeJson(store, ACK_KEY, trimmed);
}

// ── last good responses, so screens still render offline ────────────────────────
const CACHE_PREFIX = 'resqgrid-cache:';

export function readCache<T>(store: KV, key: string): { data: T; at: number } | null {
  return readJson<{ data: T; at: number }>(store, CACHE_PREFIX + key);
}

export function writeCache(store: KV, key: string, data: unknown, at: number = Date.now()): void {
  writeJson(store, CACHE_PREFIX + key, { data, at });
}
