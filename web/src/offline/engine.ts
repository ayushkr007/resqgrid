/**
 * The offline outbox state machine, kept free of Dexie, fetch and the DOM so it can be unit
 * tested with an in-memory store and a fake transport (plan doc §4.4).
 *
 * Rules:
 * 1. Never optimistic: an item is `pending` until the server answers accepted/duplicate.
 * 2. Single flight: concurrent flush() calls share one in-flight promise (no double submit).
 * 3. Bounded retries: after a network failure an item waits 2 s, 8 s, then 30 s, then it is
 *    `failed` and the UI offers Retry; an item the server rejects fails after 3 attempts.
 *    Items that failed only because of the network are retried again automatically when the
 *    phone comes back online.
 * 4. A 401 for the whole batch keeps everything pending and asks the user to log in again.
 */
import type { SyncItemKind } from '@resqgrid/contracts';

export type OutboxStatus = 'pending' | 'syncing' | 'done' | 'failed';
export type FailKind = 'network' | 'rejected';

export interface OutboxItem {
  clientId: string;
  kind: SyncItemKind;
  payload: unknown;
  createdAt: number;
  attempts: number;
  status: OutboxStatus;
  nextAttemptAt: number;
  serverId?: string;
  lastError?: string;
  failKind?: FailKind;
  /** When the server confirmed it (done). */
  doneAt?: number;
}

export interface OutboxStore {
  /** Pending items due now, oldest first, at most `limit`. */
  due(now: number, limit: number): Promise<OutboxItem[]>;
  update(clientId: string, patch: Partial<OutboxItem>): Promise<void>;
  /** Earliest nextAttemptAt among pending items, or null. */
  nextWakeAt(): Promise<number | null>;
  /** pending + syncing items (what the connectivity chip counts). */
  countWaiting(): Promise<number>;
  /** Failed items whose failure was the network: put back to pending (called when online returns). */
  revivedNetworkFailures(now: number): Promise<number>;
}

export type ItemResult =
  | { clientId: string; status: 'accepted' | 'duplicate'; serverId?: string }
  | { clientId: string; status: 'rejected'; error?: { code: string; message: string } };

/** What a transport can throw. Anything else is treated as a network failure. */
export class AuthRequiredError extends Error {
  constructor() { super('Login required'); this.name = 'AuthRequiredError'; }
}
/** The server refused the whole batch (not auth, not network). `badIndexes` names the culprits when known. */
export class BatchRejectedError extends Error {
  constructor(message: string, readonly badIndexes: number[] = []) { super(message); this.name = 'BatchRejectedError'; }
}

export type Transport = (items: OutboxItem[]) => Promise<ItemResult[]>;

export const BATCH_SIZE = 30;
/** Waits after the 1st, 2nd and 3rd failed attempt. */
export const BACKOFF_MS = [2_000, 8_000, 30_000] as const;
/**
 * Attempts allowed before an item is marked failed.
 * - network: try, wait 2 s, 8 s, 30 s, then failed (the server may simply be unreachable).
 * - rejected: the server said no; three tries is enough to rule out a passing conflict.
 */
export const MAX_ATTEMPTS: Record<FailKind, number> = { network: BACKOFF_MS.length + 1, rejected: 3 };

export interface EngineHooks {
  /** Called for every item the server confirmed or refused (e.g. to update My requests). */
  onItemSettled?: (item: OutboxItem, result: ItemResult | { status: 'failed' }) => Promise<void> | void;
  onNeedsLogin?: (needsLogin: boolean) => void;
  onSynced?: (at: number) => void;
  onWaitingCount?: (n: number) => void;
  /** Ask to be woken at this time (or cancel with null). */
  scheduleWake?: (at: number | null) => void;
  isOnline?: () => boolean;
  now?: () => number;
}

export interface SyncEngine {
  flush(): Promise<void>;
  /** Manual Retry from the UI: put one failed item back to pending now and flush. */
  retry(clientId: string): Promise<void>;
  /** The phone came back online. */
  onOnline(): Promise<void>;
  /** Clears the login flag (after a fresh login) and flushes. */
  loggedIn(): Promise<void>;
}

/** The wait before the next try after `attempts` failed attempts, or null when the item should fail. */
export function backoffAfter(attempts: number, kind: FailKind): number | null {
  return attempts >= MAX_ATTEMPTS[kind] ? null : BACKOFF_MS[Math.max(0, attempts - 1)] ?? null;
}

export function createSyncEngine(store: OutboxStore, transport: Transport, hooks: EngineHooks = {}): SyncEngine {
  const now = hooks.now ?? Date.now;
  const online = hooks.isOnline ?? (() => true);
  let inFlight: Promise<void> | null = null;
  let needsLogin = false;

  async function failAttempt(item: OutboxItem, kind: FailKind, message: string): Promise<void> {
    const attempts = item.attempts + 1;
    const wait = backoffAfter(attempts, kind);
    if (wait === null) {
      await store.update(item.clientId, { status: 'failed', attempts, lastError: message, failKind: kind });
      await hooks.onItemSettled?.({ ...item, status: 'failed', attempts, lastError: message }, { status: 'failed' });
    } else {
      await store.update(item.clientId, { status: 'pending', attempts, lastError: message, failKind: kind, nextAttemptAt: now() + wait });
    }
  }

  async function refreshCounters(): Promise<void> {
    hooks.onWaitingCount?.(await store.countWaiting());
    hooks.scheduleWake?.(await store.nextWakeAt());
  }

  async function runOnce(): Promise<void> {
    if (needsLogin || !online()) return;
    const batch = await store.due(now(), BATCH_SIZE);
    if (batch.length === 0) return;
    // Only the items actually being sent are marked syncing.
    for (const item of batch) await store.update(item.clientId, { status: 'syncing' });
    hooks.onWaitingCount?.(await store.countWaiting());

    let results: ItemResult[];
    try {
      results = await transport(batch);
    } catch (e) {
      if (e instanceof AuthRequiredError) {
        // Keep everything as it was: nothing is lost, nothing counts as an attempt.
        for (const item of batch) await store.update(item.clientId, { status: 'pending' });
        needsLogin = true;
        hooks.onNeedsLogin?.(true);
        return;
      }
      if (e instanceof BatchRejectedError) {
        const bad = new Set(e.badIndexes);
        for (const [i, item] of batch.entries()) {
          if (bad.size === 0 || bad.has(i)) await failAttempt(item, 'rejected', e.message);
          else await store.update(item.clientId, { status: 'pending' }); // innocent bystanders go again
        }
        return;
      }
      for (const item of batch) await failAttempt(item, 'network', (e as Error)?.message ?? 'Network error');
      return;
    }

    const byId = new Map(results.map((r) => [r.clientId, r]));
    const at = now();
    for (const item of batch) {
      const r = byId.get(item.clientId);
      if (!r) {
        await failAttempt(item, 'network', 'No result for this item');
      } else if (r.status === 'accepted' || r.status === 'duplicate') {
        // A duplicate means the server already has it: that is success.
        await store.update(item.clientId, { status: 'done', serverId: r.serverId, doneAt: at, lastError: undefined, failKind: undefined });
        await hooks.onItemSettled?.({ ...item, status: 'done', serverId: r.serverId }, r);
      } else {
        await failAttempt(item, 'rejected', ('error' in r ? r.error?.message : undefined) ?? 'Rejected by the server');
      }
    }
    hooks.onSynced?.(at);
  }

  async function drain(): Promise<void> {
    try {
      // Keep sending while items are due (45 items → 30 then 15; bystanders of a refused batch go
      // straight again). Items waiting on a backoff are not due, so a dead network ends the loop.
      for (let round = 0; round < 10; round++) {
        if (needsLogin || !online()) break;
        if ((await store.due(now(), 1)).length === 0) break;
        await runOnce();
      }
    } finally {
      await refreshCounters();
    }
  }

  const engine: SyncEngine = {
    flush() {
      if (inFlight) return inFlight;
      inFlight = drain().finally(() => { inFlight = null; });
      return inFlight;
    },
    async retry(clientId) {
      await store.update(clientId, { status: 'pending', attempts: 0, nextAttemptAt: now(), lastError: undefined, failKind: undefined });
      await refreshCounters();
      await engine.flush();
    },
    async onOnline() {
      await store.revivedNetworkFailures(now());
      await engine.flush();
    },
    async loggedIn() {
      if (needsLogin) { needsLogin = false; hooks.onNeedsLogin?.(false); }
      await engine.flush();
    },
  };
  return engine;
}

/** An in-memory OutboxStore for tests (and a reference for the Dexie one). */
export function memoryStore(initial: OutboxItem[] = []): OutboxStore & { all(): OutboxItem[]; add(i: OutboxItem): void } {
  const items = new Map(initial.map((i) => [i.clientId, { ...i }]));
  return {
    all: () => [...items.values()],
    add: (i) => { items.set(i.clientId, { ...i }); },
    async due(t, limit) {
      return [...items.values()]
        .filter((i) => i.status === 'pending' && i.nextAttemptAt <= t)
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(0, limit)
        .map((i) => ({ ...i }));
    },
    async update(id, patch) {
      const cur = items.get(id);
      if (cur) items.set(id, { ...cur, ...patch });
    },
    async nextWakeAt() {
      const p = [...items.values()].filter((i) => i.status === 'pending').map((i) => i.nextAttemptAt);
      return p.length ? Math.min(...p) : null;
    },
    async countWaiting() {
      return [...items.values()].filter((i) => i.status === 'pending' || i.status === 'syncing').length;
    },
    async revivedNetworkFailures(t) {
      let n = 0;
      for (const [id, i] of items) {
        if (i.status === 'failed' && i.failKind === 'network') { items.set(id, { ...i, status: 'pending', attempts: 0, nextAttemptAt: t }); n++; }
      }
      return n;
    },
  };
}
