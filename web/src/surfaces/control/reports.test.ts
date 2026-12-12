import { describe, expect, it } from 'vitest';
import { STALE_AFTER_MS, type AckCoverageEntry } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';
import { formatTime } from '../../lib/format';
import {
  areaOptions, buildAckTree, isAcked, onlyPending, presetWindow, shelterFreshness, sitrepRequest,
  timelineLink, validWindow, villageIdsInTree, MAX_SITREP_MS, type GeoTree,
} from './reports';

const ref = (id: string) => ({ id, name: id, nameOr: id });
const tree: GeoTree = [{
  ...ref('d1'),
  blocks: [
    { ...ref('b1'), gps: [
      { ...ref('g1'), villages: [{ ...ref('v1'), lat: 19.7, lng: 85.6 }, { ...ref('v2'), lat: 19.7, lng: 85.6 }] },
      { ...ref('g2'), villages: [{ ...ref('v3'), lat: 19.7, lng: 85.6 }] },
    ] },
    { ...ref('b2'), gps: [{ ...ref('g3'), villages: [{ ...ref('v4'), lat: 19.7, lng: 85.6 }] }] },
  ],
}];
const cov = (villageId: string, status: AckCoverageEntry['status']): AckCoverageEntry => ({
  villageId, villageName: villageId, villageNameOr: villageId, status,
  citizenCount: status === 'pending' ? 0 : 3, volunteerConfirmed: status === 'acknowledged', acknowledgedAt: status === 'pending' ? null : 1,
});

describe('ack tracker grouping', () => {
  const groups = buildAckTree(tree, [cov('v1', 'acknowledged'), cov('v3', 'citizens_only')], ['v1', 'v2', 'v3']);

  it('groups target villages block → GP and leaves out villages the alert does not target', () => {
    expect(groups.map((b) => b.block.id)).toEqual(['b1']);
    expect(groups[0]!.gps.map((g) => [g.gp.id, g.villages.map((v) => v.village.id)])).toEqual([['g1', ['v1', 'v2']], ['g2', ['v3']]]);
  });
  it('a target village with no coverage row is pending (No response)', () => {
    const v2 = groups[0]!.gps[0]!.villages[1]!;
    expect(v2.entry.status).toBe('pending');
    expect(v2.entry.citizenCount).toBe(0);
  });
  it('counts "x of y acknowledged" per GP and per block (citizens_only counts as acknowledged)', () => {
    expect([groups[0]!.gps[0]!.acked, groups[0]!.gps[0]!.total]).toEqual([1, 2]);
    expect([groups[0]!.gps[1]!.acked, groups[0]!.gps[1]!.total]).toEqual([1, 1]);
    expect([groups[0]!.acked, groups[0]!.total]).toEqual([2, 3]);
    expect(isAcked(cov('x', 'citizens_only'))).toBe(true);
    expect(isAcked(cov('x', 'pending'))).toBe(false);
  });
  it('"only no response" filter keeps pending villages and drops empty groups', () => {
    const p = onlyPending(groups);
    expect(p).toHaveLength(1);
    expect(p[0]!.gps.map((g) => g.gp.id)).toEqual(['g1']);
    expect(p[0]!.gps[0]!.villages.map((v) => v.village.id)).toEqual(['v2']);
  });
  it('works with the contract fixtures', () => {
    const g = buildAckTree(fixtures.geoTree, fixtures.ackCoverage, fixtures.getAlert.targetVillageIds);
    expect(g[0]!.total).toBe(2);
    expect(g[0]!.acked).toBe(1);
  });
  it('lists every village id in the area', () => {
    expect([...villageIdsInTree(tree)].sort()).toEqual(['v1', 'v2', 'v3', 'v4']);
  });
});

describe('shelter freshness', () => {
  const now = 1_000_000_000_000;
  it('never verified → never (red)', () => expect(shelterFreshness(null, now)).toBe('never'));
  it('older than 2 h → stale (amber)', () => expect(shelterFreshness(now - STALE_AFTER_MS - 1, now)).toBe('stale'));
  it('recent → fresh', () => expect(shelterFreshness(now - 60_000, now)).toBe('fresh'));
  it('exactly 2 h is still fresh', () => expect(shelterFreshness(now - STALE_AFTER_MS, now)).toBe('fresh'));
});

describe('time windows', () => {
  const now = 1_700_000_000_000;
  it('presets end now and start 2/6/24 h earlier', () => {
    expect(presetWindow('2h', now)).toEqual({ from: now - 2 * 3_600_000, to: now });
    expect(presetWindow('6h', now)).toEqual({ from: now - 6 * 3_600_000, to: now });
    expect(presetWindow('24h', now)).toEqual({ from: now - 24 * 3_600_000, to: now });
  });
  it('validates custom windows', () => {
    expect(validWindow(Number.NaN, now)).toBe('invalid');
    expect(validWindow(now, now)).toBe('order');
    expect(validWindow(now - MAX_SITREP_MS - 1, now)).toBe('tooLong');
    expect(validWindow(now - MAX_SITREP_MS, now)).toBe('ok');
  });
});

describe('SITREP request builder', () => {
  const opts = areaOptions(tree);
  it('flattens the tree in order with the right area type and depth', () => {
    expect(opts.map((o) => `${o.type}:${o.id}:${o.depth}`)).toEqual([
      'district:d1:0', 'block:b1:1', 'gp:g1:2', 'village:v1:3', 'village:v2:3', 'gp:g2:2', 'village:v3:3', 'block:b2:1', 'gp:g3:2', 'village:v4:3',
    ]);
  });
  it('takes the area type from the chosen option', () => {
    const gp = opts.find((o) => o.id === 'g2')!;
    expect(sitrepRequest(gp, 1, 2)).toEqual({ jurisdictionId: 'g2', jurisdictionType: 'gp', from: 1, to: 2 });
    const d = opts.find((o) => o.id === 'd1')!;
    expect(sitrepRequest(d, 1, 2).jurisdictionType).toBe('district');
  });
});

describe('timeline helpers', () => {
  it('links SOS entries to triage, nothing else', () => {
    expect(timelineLink({ entityType: 'sos', entityId: 'sos-1' })).toBe('/control/sos/sos-1');
    expect(timelineLink({ entityType: 'alert', entityId: 'a' })).toBeNull();
  });
  it('shows IST times whatever the device time zone (10:00 IST = 04:30 UTC)', () => {
    expect(formatTime(Date.UTC(2026, 11, 12, 4, 30), 'en')).toBe('10:00');
    expect(formatTime(Date.UTC(2026, 11, 12, 18, 45), 'en')).toBe('00:15');
  });
});
