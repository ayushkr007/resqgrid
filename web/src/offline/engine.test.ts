import { describe, expect, it } from 'vitest';
import {
  AuthRequiredError, BatchRejectedError, BATCH_SIZE, createSyncEngine, memoryStore, type ItemResult, type OutboxItem, type Transport,
} from './engine';

let seq = 0;
function item(over: Partial<OutboxItem> = {}): OutboxItem {
  seq++;
  return {
    clientId: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    kind: 'sos.create', payload: {}, createdAt: seq, attempts: 0, status: 'pending', nextAttemptAt: 0, ...over,
  };
}

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => { t += ms; } };
}

const acceptAll: Transport = async (items) => items.map((i) => ({ clientId: i.clientId, status: 'accepted', serverId: `srv-${i.clientId.slice(-4)}` }));

describe('outbox engine', () => {
  it('accepted and duplicate both count as done; never done before the server answers', async () => {
    const a = item(); const b = item();
    const store = memoryStore([a, b]);
    let seen: OutboxItem['status'][] = [];
    const transport: Transport = async (items) => {
      seen = store.all().map((i) => i.status); // during the request
      return [{ clientId: a.clientId, status: 'accepted', serverId: 's1' }, { clientId: b.clientId, status: 'duplicate', serverId: 's2' }];
    };
    await createSyncEngine(store, transport).flush();
    expect(seen).toEqual(['syncing', 'syncing']);
    expect(store.all().map((i) => [i.status, i.serverId])).toEqual([['done', 's1'], ['done', 's2']]);
  });

  it('rejected items retry with backoff and fail after 3 attempts', async () => {
    const c = clock();
    const x = item();
    const store = memoryStore([x]);
    const reject: Transport = async (items) => items.map((i) => ({ clientId: i.clientId, status: 'rejected', error: { code: 'CONFLICT', message: 'nope' } }) as ItemResult);
    const eng = createSyncEngine(store, reject, { now: c.now });

    await eng.flush();
    let s = store.all()[0]!;
    expect([s.status, s.attempts, s.nextAttemptAt - c.now()]).toEqual(['pending', 1, 2_000]);

    await eng.flush(); // not due yet: nothing sent
    expect(store.all()[0]!.attempts).toBe(1);

    c.advance(2_000); await eng.flush();
    s = store.all()[0]!;
    expect([s.status, s.attempts, s.nextAttemptAt - c.now()]).toEqual(['pending', 2, 8_000]);

    c.advance(8_000); await eng.flush();
    s = store.all()[0]!;
    expect([s.status, s.attempts, s.lastError, s.failKind]).toEqual(['failed', 3, 'nope', 'rejected']);
  });

  it('network errors back off 2 s / 8 s / 30 s, then fail; coming back online revives them', async () => {
    const c = clock();
    const store = memoryStore([item()]);
    const down: Transport = async () => { throw new TypeError('Failed to fetch'); };
    const eng = createSyncEngine(store, down, { now: c.now });
    const waits: number[] = [];
    for (let k = 0; k < 4; k++) {
      await eng.flush();
      const s = store.all()[0]!;
      if (s.status === 'pending') { waits.push(s.nextAttemptAt - c.now()); c.advance(s.nextAttemptAt - c.now()); }
    }
    expect(waits).toEqual([2_000, 8_000, 30_000]);
    expect(store.all()[0]!).toMatchObject({ status: 'failed', attempts: 4, failKind: 'network' });

    await eng.onOnline(); // still down, so it starts the cycle again from attempt 1
    expect(store.all()[0]!).toMatchObject({ status: 'pending', attempts: 1 });
  });

  it('a 401 keeps everything pending without counting an attempt, and asks for login', async () => {
    const store = memoryStore([item(), item()]);
    let needs = false;
    let calls = 0;
    const auth: Transport = async () => { calls++; throw new AuthRequiredError(); };
    const eng = createSyncEngine(store, auth, { onNeedsLogin: (v) => { needs = v; } });
    await eng.flush();
    expect(needs).toBe(true);
    expect(store.all().map((i) => [i.status, i.attempts])).toEqual([['pending', 0], ['pending', 0]]);
    await eng.flush(); // paused until login: no new request
    expect(calls).toBe(1);
  });

  it('after login, the paused queue is sent', async () => {
    const store = memoryStore([item()]);
    let fail = true;
    const t: Transport = async (items) => { if (fail) throw new AuthRequiredError(); return acceptAll(items); };
    let needs: boolean | null = null;
    const eng = createSyncEngine(store, t, { onNeedsLogin: (v) => { needs = v; } });
    await eng.flush();
    fail = false;
    await eng.loggedIn();
    expect(needs).toBe(false);
    expect(store.all()[0]!.status).toBe('done');
  });

  it('single flight: two concurrent flushes send one request', async () => {
    const store = memoryStore([item(), item()]);
    let calls = 0;
    const slow: Transport = async (items) => { calls++; await new Promise((r) => setTimeout(r, 20)); return acceptAll(items); };
    const eng = createSyncEngine(store, slow);
    await Promise.all([eng.flush(), eng.flush()]);
    expect(calls).toBe(1);
    expect(store.all().every((i) => i.status === 'done')).toBe(true);
  });

  it('sends at most 30 per request and marks only the sent ones as syncing', async () => {
    const store = memoryStore(Array.from({ length: 45 }, () => item()));
    const sizes: number[] = [];
    const syncingDuring: number[] = [];
    const t: Transport = async (items) => {
      sizes.push(items.length);
      syncingDuring.push(store.all().filter((i) => i.status === 'syncing').length);
      return acceptAll(items);
    };
    await createSyncEngine(store, t).flush();
    expect(sizes).toEqual([BATCH_SIZE, 15]);
    expect(syncingDuring).toEqual([BATCH_SIZE, 15]);
    expect(store.all().every((i) => i.status === 'done')).toBe(true);
  });

  it('does nothing while offline', async () => {
    const store = memoryStore([item()]);
    let calls = 0;
    await createSyncEngine(store, async (i) => { calls++; return acceptAll(i); }, { isOnline: () => false }).flush();
    expect(calls).toBe(0);
    expect(store.all()[0]!.status).toBe('pending');
  });

  it('a batch refused for one bad item fails that item only; the rest go again', async () => {
    const store = memoryStore([item(), item(), item()]);
    let call = 0;
    const t: Transport = async (items) => {
      call++;
      if (call === 1) throw new BatchRejectedError('bad item', [1]);
      return acceptAll(items);
    };
    const eng = createSyncEngine(store, t);
    await eng.flush();
    const [a, b, c] = store.all();
    expect(a!.status).toBe('done');
    expect(b).toMatchObject({ status: 'pending', attempts: 1, failKind: 'rejected' });
    expect(c!.status).toBe('done');
  });

  it('manual retry resets a failed item and sends it', async () => {
    const store = memoryStore([item({ status: 'failed', attempts: 3, failKind: 'rejected', lastError: 'x' })]);
    const eng = createSyncEngine(store, acceptAll);
    await eng.retry(store.all()[0]!.clientId);
    expect(store.all()[0]!).toMatchObject({ status: 'done', lastError: undefined });
  });

  it('reports the waiting count and the next wake-up time', async () => {
    const c = clock();
    const store = memoryStore([item()]);
    let waiting = -1; let wake: number | null = -1;
    const down: Transport = async () => { throw new TypeError('offline'); };
    await createSyncEngine(store, down, { now: c.now, onWaitingCount: (n) => { waiting = n; }, scheduleWake: (at) => { wake = at; } }).flush();
    expect(waiting).toBe(1);
    expect(wake).toBe(c.now() + 2_000);
  });
});
