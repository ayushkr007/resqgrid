import { describe, expect, it } from 'vitest';
import { ShelterUpdateReq } from '@resqgrid/contracts';
import { relativeTime } from './format';
import {
  buildShelterPayload, clampOccupancy, fillPct, formFromShelter, isUnverified, nextSupply, parseNeed,
  pickManagerShelter, sortByDistance, validateOccupancy,
} from './shelter';

const CID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';

describe('occupancy', () => {
  it('clamps to whole people, never below 0', () => {
    expect(clampOccupancy(-3)).toBe(0);
    expect(clampOccupancy(12.6)).toBe(13);
    expect(clampOccupancy(Number.NaN)).toBe(0);
    expect(clampOccupancy(450)).toBe(450); // above capacity is kept, but flagged below
  });
  it('validates against capacity', () => {
    expect(validateOccupancy(0, 400)).toBeNull();
    expect(validateOccupancy(400, 400)).toBeNull();
    expect(validateOccupancy(401, 400)).toBe('over');
    expect(validateOccupancy(999, 400)).toBe('over');
    expect(validateOccupancy(-1, 400)).toBe('negative');
  });
  it('fills the capacity bar 0–100', () => {
    expect(fillPct(180, 400)).toBe(45);
    expect(fillPct(999, 400)).toBe(100);
    expect(fillPct(5, 0)).toBe(0);
  });
});

describe('supplies', () => {
  it('cycles ok → low → out → ok', () => {
    expect(nextSupply('ok')).toBe('low');
    expect(nextSupply('low')).toBe('out');
    expect(nextSupply('out')).toBe('ok');
  });
  it('prefills from the shelter, defaulting unknown supplies to OK', () => {
    const f = formFromShelter({ occupancy: 10, supplies: null, readiness: null });
    expect(f.supplies).toEqual({ food: 'ok', water: 'ok', med: 'ok', power: 'ok', toilets: 'ok' });
    expect(f.readiness).toEqual({ doors: false, generator: false, firstAid: false });
    const g = formFromShelter({ occupancy: 10, supplies: { food: 'ok', water: 'low', med: 'ok', power: 'out', toilets: 'ok' }, readiness: { doors: true, generator: false, firstAid: true } });
    expect(g.supplies.water).toBe('low');
    expect(g.readiness.doors).toBe(true);
  });
});

describe('shelter payload', () => {
  const base = { ...formFromShelter({ occupancy: 0, supplies: null, readiness: null }), occupancy: 180 };

  it('builds a valid ShelterUpdateReq with one clientId', () => {
    const p = buildShelterPayload({ ...base, supplies: { ...base.supplies, water: 'low' }, note: '  ok  ' }, 'shl-1', CID);
    expect(ShelterUpdateReq.safeParse(p).success).toBe(true);
    expect(p.clientId).toBe(CID);
    expect(p.supplies.water).toBe('low');
    expect(p.note).toBe('ok');
    expect('newNeed' in p).toBe(false);
  });
  it('adds a supply request only with an item and a positive quantity', () => {
    expect(parseNeed('Water packets', '200')).toEqual({ item: 'Water packets', quantity: 200 });
    expect(parseNeed('', '200')).toBeNull();
    expect(parseNeed('Water', '0')).toBeNull();
    expect(parseNeed('Water', 'abc')).toBeNull();
    const p = buildShelterPayload({ ...base, needItem: 'Water packets', needQty: '200' }, 'shl-1', CID);
    expect(p.newNeed).toEqual({ item: 'Water packets', quantity: 200 });
    expect(ShelterUpdateReq.safeParse(p).success).toBe(true);
  });
  it('drops an empty note', () => {
    expect('note' in buildShelterPayload({ ...base, note: '   ' }, 'shl-1', CID)).toBe(false);
  });
});

describe('manager shelter selection', () => {
  const a = { id: 'a', managerName: 'Shelter Manager (demo)' };
  const b = { id: 'b', managerName: 'Someone else' };
  it('picks the shelter managed by this user', () => expect(pickManagerShelter([b, a], 'Shelter Manager (demo)')?.id).toBe('a'));
  it('falls back to the only shelter in the village', () => expect(pickManagerShelter([b], 'Nobody')?.id).toBe('b'));
  it('returns null when it cannot tell', () => expect(pickManagerShelter([a, b], 'Nobody')).toBeNull());
});

describe('distance sort', () => {
  const near = { id: 'near', lat: 19.735, lng: 85.613 };
  const far = { id: 'far', lat: 19.9, lng: 85.9 };
  it('puts the nearest first', () => {
    const r = sortByDistance([far, near], { lat: 19.733, lng: 85.611 });
    expect(r.map((x) => x.item.id)).toEqual(['near', 'far']);
    expect(r[0]!.km).toBeLessThan(1);
  });
  it('keeps the order without a reference point', () => {
    expect(sortByDistance([far, near], null).map((x) => x.km)).toEqual([null, null]);
  });
});

describe('verified time', () => {
  const now = 1_000_000_000_000;
  it('formats minutes ago in both languages', () => {
    expect(relativeTime(now - 30_000, now, 'en')).toBe('just now');
    expect(relativeTime(now - 25 * 60_000, now, 'en')).toBe('25 min ago');
    expect(relativeTime(now - 25 * 60_000, now, 'or')).toContain('25');
  });
  it('shows "Not verified recently" for stale or never-verified shelters', () => {
    expect(isUnverified('stale', now)).toBe(true);
    expect(isUnverified('ready', null)).toBe(true);
    expect(isUnverified('filling', now)).toBe(false);
  });
});
