/**
 * Wires the outbox engine to the real world: Dexie storage, POST /sync, browser events and the
 * network/session stores. Started once from <SyncBoot/> in providers.tsx.
 *
 * Triggers for a flush: app start, the 'online' event, the app coming back to the foreground,
 * a timer for the next retry, after every enqueue (when online), and after a fresh login.
 */
import { SyncReq, type SyncItem } from '@resqgrid/contracts';
import { ApiError, request } from '../api/client';
import { getDeviceId, useSession } from '../state/session';
import { useNetwork } from '../state/network';
import { db, dexieStore, recoverInterrupted } from './db';
import {
  AuthRequiredError, BatchRejectedError, createSyncEngine, type ItemResult, type OutboxItem, type SyncEngine, type Transport,
} from './engine';

/** Converts outbox items to the wire format and maps API failures to what the engine understands. */
export function makeTransport(send: (body: { deviceId: string; items: SyncItem[] }) => Promise<{ results: ItemResult[] }>, deviceId: () => string): Transport {
  return async (items: OutboxItem[]) => {
    const body = {
      deviceId: deviceId(),
      items: items.map((i) => ({ clientId: i.clientId, kind: i.kind, createdAt: i.createdAt, payload: i.payload }) as SyncItem),
    };
    try {
      const res = await send(body);
      return res.results;
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.code === 'AUTH') throw new AuthRequiredError();
        if (e.code === 'NETWORK' || e.code === 'SERVER' || e.code === 'RATE_LIMIT') throw e;
        // VALIDATION from the client-side check names the bad items: "items.3.payload.peopleCount".
        const bad = Object.keys(e.fields ?? {})
          .map((k) => /^items\.(\d+)\./.exec(k)?.[1])
          .filter((x): x is string => x !== undefined)
          .map(Number);
        throw new BatchRejectedError(e.message, [...new Set(bad)]);
      }
      throw e;
    }
  };
}

let engine: SyncEngine | null = null;
let wakeTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleWake(at: number | null): void {
  if (wakeTimer) clearTimeout(wakeTimer);
  wakeTimer = null;
  if (at === null) return;
  wakeTimer = setTimeout(() => { void engine?.flush(); }, Math.max(250, at - Date.now()));
}

function getEngine(): SyncEngine {
  if (engine) return engine;
  const net = useNetwork.getState();
  engine = createSyncEngine(
    dexieStore,
    makeTransport((body) => request('sync', { body }), getDeviceId),
    {
      isOnline: () => useNetwork.getState().online,
      onWaitingCount: (n) => net.setPendingCount(n),
      onSynced: (at) => net.markSynced(at),
      onNeedsLogin: (v) => net.setNeedsLogin(v),
      scheduleWake,
      onItemSettled: async (item, result) => {
        if (item.kind === 'sos.create' && result.status !== 'failed' && result.status !== 'rejected') {
          await db.myRequests.update(item.clientId, { serverId: result.serverId });
        }
      },
    },
  );
  return engine;
}

/** Flush now (safe to call any time; concurrent calls share one request). */
export function flush(): Promise<void> {
  return getEngine().flush();
}

export function retryItem(clientId: string): Promise<void> {
  return getEngine().retry(clientId);
}

/**
 * Queues one write. Validated against the contract first, so a bad item can never poison a batch.
 * Returns the clientId. Never optimistic: the UI reads the item's status from IndexedDB.
 */
export async function enqueue<K extends SyncItem['kind']>(kind: K, payload: Extract<SyncItem, { kind: K }>['payload'], clientId: string): Promise<string> {
  const createdAt = Date.now();
  const item = { clientId, kind, createdAt, payload } as SyncItem;
  const check = SyncReq.safeParse({ deviceId: getDeviceId(), items: [item] });
  if (!check.success) throw new Error(`Invalid ${kind}: ${check.error.issues[0]?.message ?? 'bad item'}`);
  await db.outbox.put({ clientId, kind, payload, createdAt, attempts: 0, status: 'pending', nextAttemptAt: createdAt });
  useNetwork.getState().setPendingCount(await dexieStore.countWaiting());
  if (useNetwork.getState().online) void flush();
  return clientId;
}

let started = false;

/** Starts the engine once per page load. */
export async function startSync(): Promise<void> {
  if (started || typeof window === 'undefined') return;
  started = true;
  await recoverInterrupted();
  const eng = getEngine();

  window.addEventListener('online', () => { void eng.onOnline(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void eng.flush();
  });
  // A fresh login (new token) clears the "log in again" state and sends what was waiting.
  let lastToken = useSession.getState().token;
  useSession.subscribe((s) => {
    if (s.token && s.token !== lastToken) void eng.loggedIn();
    lastToken = s.token;
  });

  useNetwork.getState().setPendingCount(await dexieStore.countWaiting());
  await eng.flush();
}
