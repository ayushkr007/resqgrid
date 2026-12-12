import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { db, type MyRequest } from './db';
import type { OutboxItem } from './engine';

/**
 * Re-renders whenever the IndexedDB data a query reads changes (Dexie liveQuery; no extra library).
 * `initial` is shown until the first result arrives.
 */
export function useLive<T>(query: () => Promise<T>, deps: readonly unknown[], initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setValue, error: (e) => console.error('liveQuery failed', e) });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

/** One outbox item (undefined while loading or if it was never queued). */
export function useOutboxItem(clientId: string | null | undefined): OutboxItem | undefined {
  return useLive(() => (clientId ? db.outbox.get(clientId) : Promise.resolve(undefined)), [clientId], undefined);
}

/** Outbox items of one kind, oldest first. */
export function useOutboxKind(kind: OutboxItem['kind']): OutboxItem[] {
  return useLive(() => db.outbox.where('kind').equals(kind).sortBy('createdAt'), [kind], []);
}

/** SOS created on this phone, newest first, each with its outbox item. */
export function useMyRequests(): { req: MyRequest; item: OutboxItem | undefined }[] {
  return useLive(async () => {
    const reqs = await db.myRequests.orderBy('createdAt').reverse().toArray();
    const items = await db.outbox.bulkGet(reqs.map((r) => r.clientId));
    return reqs.map((req, i) => ({ req, item: items[i] }));
  }, [], []);
}
