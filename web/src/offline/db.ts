/**
 * IndexedDB (via Dexie) for everything that must survive offline and app restarts:
 * - outbox:     writes waiting for the server (SOS, acknowledgements, task updates, shelter updates)
 * - myRequests: SOS created on this phone, so My requests shows them before the server knows them
 *
 * Read caches (last good alert, shelters, tasks, My requests from the server) stay in
 * localStorage via useApi({ cacheKey }): they are small, and being synchronous they paint on the
 * very first frame offline. IndexedDB is used where durability and querying matter.
 */
import Dexie, { type Table } from 'dexie';
import type { SosType, Vulnerability } from '@resqgrid/contracts';
import type { OutboxItem, OutboxStore } from './engine';

export interface MyRequest {
  clientId: string;
  serverId?: string;
  createdAt: number;
  villageId: string;
  type: SosType;
  peopleCount: number;
  vulnerability: Vulnerability;
  note?: string;
  /** Who sent it from this phone: the resident themself, or a volunteer for a resident. */
  by: 'resident' | 'volunteer';
  callbackPhone?: string;
}

class ResQGridDB extends Dexie {
  outbox!: Table<OutboxItem, string>;
  myRequests!: Table<MyRequest, string>;

  constructor() {
    super('resqgrid');
    this.version(1).stores({
      outbox: '&clientId, status, kind, createdAt, nextAttemptAt',
      myRequests: '&clientId, serverId, createdAt',
    });
  }
}

export const db = new ResQGridDB();

/** The OutboxStore the sync engine uses, backed by Dexie. */
export const dexieStore: OutboxStore = {
  async due(now, limit) {
    const pending = await db.outbox.where('status').equals('pending').toArray();
    return pending.filter((i) => i.nextAttemptAt <= now).sort((a, b) => a.createdAt - b.createdAt).slice(0, limit);
  },
  async update(clientId, patch) {
    await db.outbox.update(clientId, patch);
  },
  async nextWakeAt() {
    const pending = await db.outbox.where('status').equals('pending').toArray();
    return pending.length ? Math.min(...pending.map((i) => i.nextAttemptAt)) : null;
  },
  async countWaiting() {
    return db.outbox.where('status').anyOf(['pending', 'syncing']).count();
  },
  async revivedNetworkFailures(now) {
    const failed = await db.outbox.where('status').equals('failed').toArray();
    const network = failed.filter((i) => i.failKind === 'network');
    await Promise.all(network.map((i) => db.outbox.update(i.clientId, { status: 'pending', attempts: 0, nextAttemptAt: now })));
    return network.length;
  },
};

/**
 * Items left "syncing" by a closed tab or a crash were never confirmed: put them back to pending.
 * Called once at start-up, before the first flush.
 */
export async function recoverInterrupted(): Promise<void> {
  const stuck = await db.outbox.where('status').equals('syncing').toArray();
  await Promise.all(stuck.map((i) => db.outbox.update(i.clientId, { status: 'pending' })));
}
