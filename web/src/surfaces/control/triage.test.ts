import { describe, expect, it } from 'vitest';
import { SOS_STATUS, type SosStatus } from '@resqgrid/contracts';
import en from '../../i18n/en.json';
import or from '../../i18n/or.json';
import { activityLabelKey, KNOWN_ACTIONS } from './activityLabels';
import {
  distanceLabel, emptyPhoneRequest, legalActions, normalisePhone, sortQueue, validatePhoneRequest, waiting,
} from './triage';

const get = (obj: unknown, key: string): unknown =>
  key.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);

describe('legalActions', () => {
  const expected: Record<SosStatus, string[]> = {
    received: ['verify', 'verifyAssign', 'duplicate'],
    verified: ['assign', 'escalate'],
    assigned: ['escalate'],
    in_progress: ['escalate'],
    resolved: [],
    escalated: ['assign'],
    duplicate: [],
  };
  for (const s of SOS_STATUS) {
    it(`deoc_officer on ${s}`, () => expect(legalActions(s, 'deoc_officer').sort()).toEqual([...expected[s]].sort()));
  }
  it('block officer gets the same actions', () => expect(legalActions('received', 'block_officer')).toEqual(legalActions('received', 'deoc_officer')));
  it('collector is read-only', () => SOS_STATUS.forEach((s) => expect(legalActions(s, 'collector')).toEqual([])));
  it('field roles get nothing', () => expect(legalActions('received', 'volunteer')).toEqual([]));
  it('assign never appears from received (verify first)', () => expect(legalActions('received', 'deoc_officer')).not.toContain('assign'));
});

describe('sortQueue', () => {
  it('priority first, then longest waiting', () => {
    const q = sortQueue([
      { id: 'a', priority: 'normal', receivedAt: 100 },
      { id: 'b', priority: 'critical', receivedAt: 300 },
      { id: 'c', priority: 'high', receivedAt: 200 },
      { id: 'd', priority: 'high', receivedAt: 50 },
      { id: 'e', priority: 'low', receivedAt: 1 },
    ] as const);
    expect(q.map((x) => x.id)).toEqual(['b', 'd', 'c', 'a', 'e']);
  });
  it('does not mutate the input', () => {
    const input = [{ priority: 'low' as const, receivedAt: 1 }, { priority: 'critical' as const, receivedAt: 2 }];
    sortQueue(input);
    expect(input[0]!.priority).toBe('low');
  });
});

describe('activity labels', () => {
  it('every backend audit action has an English and Odia label', () => {
    for (const a of KNOWN_ACTIONS) {
      const key = activityLabelKey(a);
      expect(key).not.toBe('dashboard.action.other');
      expect(typeof get(en, key), `${a} en`).toBe('string');
      expect(typeof get(or, key), `${a} or`).toBe('string');
    }
  });
  it('unknown codes fall back to a generic label', () => {
    expect(activityLabelKey('something.new')).toBe('dashboard.action.other');
    expect(typeof get(en, 'dashboard.action.other')).toBe('string');
  });
});

describe('phone request form', () => {
  const valid = { ...emptyPhoneRequest(), villageId: 'vil-a', type: 'medical' as const, people: '2' };
  it('valid form has no errors', () => expect(validatePhoneRequest(valid)).toEqual({}));
  it('phone is optional', () => expect(validatePhoneRequest({ ...valid, phone: '' })).toEqual({}));
  it('requires village and type', () => {
    const e = validatePhoneRequest(emptyPhoneRequest());
    expect(e.villageId).toBe('triage.phone.villageRequired');
    expect(e.type).toBe('triage.phone.typeRequired');
  });
  it('rejects bad phone numbers', () => {
    expect(validatePhoneRequest({ ...valid, phone: '12345' }).phone).toBeDefined();
    expect(validatePhoneRequest({ ...valid, phone: '5123456789' }).phone).toBeDefined();
    expect(validatePhoneRequest({ ...valid, phone: '98765 43210' }).phone).toBeUndefined();
  });
  it('people must be 1–200', () => {
    expect(validatePhoneRequest({ ...valid, people: '0' }).people).toBeDefined();
    expect(validatePhoneRequest({ ...valid, people: '201' }).people).toBeDefined();
    expect(validatePhoneRequest({ ...valid, people: '2.5' }).people).toBeDefined();
  });
  it('note at most 500 characters', () => expect(validatePhoneRequest({ ...valid, note: 'x'.repeat(501) }).note).toBeDefined());
  it('normalises phone', () => {
    expect(normalisePhone('98765 43210')).toBe('9876543210');
    expect(normalisePhone('+91 98765 43210')).toBe('9876543210');
    expect(normalisePhone('')).toBeUndefined();
  });
});

describe('formatting', () => {
  it('distance', () => {
    expect(distanceLabel(null)).toBe('');
    expect(distanceLabel(120)).toBe('120 m');
    expect(distanceLabel(1234)).toBe('1.2 km');
  });
  it('waiting time', () => {
    const now = 10_000_000;
    expect(waiting(now - 30_000, now, 'en')).toBe('<1 min');
    expect(waiting(now - 12 * 60_000, now, 'en')).toBe('12 min');
    expect(waiting(now - 125 * 60_000, now, 'en')).toBe('2 h 5 min');
    expect(waiting(now - 120 * 60_000, now, 'en')).toBe('2 h');
    expect(waiting(now - 12 * 60_000, now, 'or')).toBe('12 ମିନିଟ');
  });
});
