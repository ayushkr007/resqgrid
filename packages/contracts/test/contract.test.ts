import { describe, expect, it } from 'vitest';
import { fixtures } from '../fixtures';
import {
  computeShelterStatus, canSosTransition, canTaskTransition, routes, SOS_STATUS, TASK_STATUS,
  STALE_AFTER_MS, SyncReq, buildPath, type RouteKey,
} from '../src';

describe('fixtures (IC-0)', () => {
  const keys = Object.keys(routes) as RouteKey[];

  it('has exactly 44 routes, each with a fixture', () => {
    expect(keys).toHaveLength(44);
    expect(Object.keys(fixtures).sort()).toEqual([...keys].sort());
  });

  for (const key of Object.keys(routes) as RouteKey[]) {
    it(`${key} fixture matches its response schema`, () => {
      const result = routes[key].res.safeParse(fixtures[key]);
      if (!result.success) throw new Error(`${key}: ${result.error.message}`);
    });
  }

  it('route paths are unique per method', () => {
    const seen = new Set<string>();
    for (const r of Object.values(routes)) {
      const k = `${r.method} ${r.path}`;
      expect(seen.has(k), k).toBe(false);
      seen.add(k);
    }
  });
});

describe('status machines', () => {
  it('terminal states have no exits', () => {
    expect(SOS_STATUS.filter((s) => SOS_STATUS.some((t) => canSosTransition(s, t)))).not.toContain('resolved');
    expect(canSosTransition('duplicate', 'verified')).toBe(false);
    expect(TASK_STATUS.some((t) => canTaskTransition('resolved', t))).toBe(false);
  });
  it('a task cannot jump from assigned to resolved', () => {
    expect(canTaskTransition('assigned', 'resolved')).toBe(false);
  });
});

describe('computeShelterStatus', () => {
  const now = 1_000_000_000_000;
  it('full beats everything', () => expect(computeShelterStatus({ occupancy: 400, capacity: 400, lastVerifiedAt: null }, now)).toBe('full'));
  it('stale when never verified', () => expect(computeShelterStatus({ occupancy: 10, capacity: 400, lastVerifiedAt: null }, now)).toBe('stale'));
  it('stale after 2 hours', () => expect(computeShelterStatus({ occupancy: 10, capacity: 400, lastVerifiedAt: now - STALE_AFTER_MS - 1 }, now)).toBe('stale'));
  it('filling', () => expect(computeShelterStatus({ occupancy: 180, capacity: 400, lastVerifiedAt: now }, now)).toBe('filling'));
  it('ready', () => expect(computeShelterStatus({ occupancy: 0, capacity: 400, lastVerifiedAt: now }, now)).toBe('ready'));
});

describe('sync request', () => {
  const sos = {
    clientId: '0e3a6b9c-1d2e-4f30-9a4b-5c6d7e8f9a0b', villageId: 'v', type: 'medical', peopleCount: 1,
    vulnerability: { elderly: false, disability: false, pregnant: false, children: false },
  };
  it('accepts matching clientIds', () => {
    expect(SyncReq.safeParse({ deviceId: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f', items: [{ clientId: sos.clientId, kind: 'sos.create', createdAt: 1, payload: sos }] }).success).toBe(true);
  });
  it('rejects mismatched clientIds', () => {
    expect(SyncReq.safeParse({ deviceId: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f', items: [{ clientId: '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e', kind: 'sos.create', createdAt: 1, payload: sos }] }).success).toBe(false);
  });
});

describe('buildPath', () => {
  it('fills params', () => expect(buildPath('/sos/:id/assign', { id: 'a b' })).toBe('/sos/a%20b/assign'));
  it('throws on missing params', () => expect(() => buildPath('/sos/:id', {})).toThrow());
});
