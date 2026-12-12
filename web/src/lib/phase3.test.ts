import { describe, expect, it } from 'vitest';
import type { MySosDTO, TaskDTO } from '@resqgrid/contracts';
import { buildSosPayload, clampPeople, smsBody, smsHref, usableGps, vulnerabilityFromProfile, type SosForm } from './sos';
import { effectiveStatus, nextActions, noteRule, sortTasks } from './tasks';
import { mergeRequests } from './requests';
import type { MyRequest } from '../offline/db';
import type { OutboxItem } from '../offline/engine';

const CID = '0e3a6b9c-1d2e-4f30-9a4b-5c6d7e8f9a0b';
const form = (over: Partial<SosForm> = {}): SosForm => ({
  type: 'medical', peopleCount: 2, vulnerability: vulnerabilityFromProfile(null), note: '', callbackPhone: '', ...over,
});

describe('SOS payload', () => {
  it('pre-fills vulnerability from the household profile', () => {
    expect(vulnerabilityFromProfile({ elderly: true, fisherfolk: true, children: false })).toEqual({ elderly: true, disability: false, pregnant: false, children: false });
    expect(vulnerabilityFromProfile(null)).toEqual({ elderly: false, disability: false, pregnant: false, children: false });
  });

  it('uses GPS when it is inside India, otherwise leaves lat/lng out (server uses the village)', () => {
    const withGps = buildSosPayload(form(), { clientId: CID, villageId: 'v', gps: { lat: 19.7341234, lng: 85.6125678 }, allowCallback: false });
    expect(withGps.ok && withGps.payload).toMatchObject({ lat: 19.73412, lng: 85.61257 });
    const abroad = buildSosPayload(form(), { clientId: CID, villageId: 'v', gps: { lat: 51.5, lng: -0.1 }, allowCallback: false });
    expect(abroad.ok && 'lat' in abroad.payload).toBe(false);
    const none = buildSosPayload(form(), { clientId: CID, villageId: 'v', gps: null, allowCallback: false });
    expect(none.ok && 'lng' in none.payload).toBe(false);
    expect(usableGps({ lat: Number.NaN, lng: 85 })).toBeNull();
  });

  it('requires a type; clamps people to 1–200; trims the note', () => {
    expect(buildSosPayload(form({ type: null }), { clientId: CID, villageId: 'v', gps: null, allowCallback: false })).toEqual({ ok: false, fields: { type: 'required' } });
    const r = buildSosPayload(form({ peopleCount: 999, note: '  help  ' }), { clientId: CID, villageId: 'v', gps: null, allowCallback: false });
    expect(r.ok && [r.payload.peopleCount, r.payload.note]).toEqual([200, 'help']);
    expect(clampPeople(0)).toBe(1);
  });

  it('callback phone only for volunteers, and must be a valid mobile', () => {
    const citizen = buildSosPayload(form({ callbackPhone: '9876543210' }), { clientId: CID, villageId: 'v', gps: null, allowCallback: false });
    expect(citizen.ok && 'callbackPhone' in citizen.payload).toBe(false);
    const bad = buildSosPayload(form({ callbackPhone: '12345' }), { clientId: CID, villageId: 'v', gps: null, allowCallback: true });
    expect(bad).toEqual({ ok: false, fields: { callbackPhone: 'invalid' } });
    const good = buildSosPayload(form({ callbackPhone: '98765 43210' }), { clientId: CID, villageId: 'v', gps: null, allowCallback: true });
    expect(good.ok && good.payload.callbackPhone).toBe('9876543210');
  });
});

describe('SMS fallback', () => {
  it('builds a short plain body', () => {
    expect(smsBody({ type: 'food_water', peopleCount: 3, villageName: 'Arakhakuda', vulnerability: { elderly: true, disability: false, pregnant: false, children: true }, gps: { lat: 19.73, lng: 85.61 } }))
      .toBe('SOS; FOOD WATER; 3 people; Arakhakuda; vulnerable: elderly, children; GPS 19.73,85.61');
    expect(smsBody({ type: null, peopleCount: 1, villageName: 'X', vulnerability: vulnerabilityFromProfile(null), gps: null })).toBe('SOS; HELP; 1 people; X');
  });
  it('no number configured → no link', () => {
    expect(smsHref('', 'x')).toBeNull();
    expect(smsHref(undefined, 'x')).toBeNull();
    expect(smsHref('+91 1077', 'a b')).toBe('sms:+911077?body=a%20b');
  });
});

describe('task buttons', () => {
  it('shows only legal next states, never "assigned"', () => {
    expect(nextActions('assigned')).toEqual(['accepted', 'escalated']);
    expect(nextActions('reached')).toEqual(['resolved', 'needs_help', 'escalated']);
    expect(nextActions('resolved')).toEqual([]);
    expect(nextActions('escalated')).toEqual(['resolved']);
  });
  it('queued offline updates move the status on', () => {
    expect(effectiveStatus('assigned', ['accepted', 'on_the_way'])).toBe('on_the_way');
    expect(effectiveStatus('assigned', [])).toBe('assigned');
  });
  it('a note is required only to resolve', () => {
    expect(noteRule('resolved')).toBe('required');
    expect(noteRule('accepted')).toBe('none');
    expect(noteRule('needs_help')).toBe('optional');
  });
  it('sorts open first, then priority, then newest', () => {
    const t = (id: string, status: TaskDTO['status'], priority: TaskDTO['priority'], createdAt: number) => ({ id, status, priority, createdAt }) as TaskDTO;
    expect(sortTasks([t('a', 'resolved', 'critical', 9), t('b', 'assigned', 'normal', 5), t('c', 'accepted', 'high', 1), t('d', 'assigned', 'normal', 7)]).map((x) => x.id))
      .toEqual(['c', 'd', 'b', 'a']);
  });
});

describe('My requests merge', () => {
  const req = (clientId: string, createdAt: number): MyRequest => ({
    clientId, createdAt, villageId: 'v', type: 'medical', peopleCount: 2, vulnerability: vulnerabilityFromProfile(null), by: 'resident',
  });
  const out = (clientId: string, status: OutboxItem['status']): OutboxItem => ({ clientId, kind: 'sos.create', payload: {}, createdAt: 0, attempts: 0, status, nextAttemptAt: 0 });
  const srv = (clientId: string, status: MySosDTO['status']): MySosDTO => ({
    id: `s-${clientId}`, clientId, type: 'medical', peopleCount: 2, status, assigneeName: status === 'assigned' ? 'Vol' : null, timeline: [{ status: 'received', at: 50 }],
  });

  it('shows local items as Pending Sync until the server lists them, then only once', () => {
    const rows = mergeRequests([{ req: req('a', 100), item: out('a', 'pending') }, { req: req('b', 200), item: out('b', 'done') }], [srv('b', 'assigned')]);
    expect(rows.map((r) => [r.clientId, r.local, r.status, r.assigneeName])).toEqual([['b', null, 'assigned', 'Vol'], ['a', 'pending', null, null]]);
  });
  it('confirmed by sync but not yet listed shows as Received', () => {
    expect(mergeRequests([{ req: req('a', 1), item: out('a', 'done') }], [])[0]).toMatchObject({ local: null, status: 'received' });
  });
  it('includes server requests made on another phone', () => {
    expect(mergeRequests([], [srv('z', 'resolved')]).map((r) => r.clientId)).toEqual(['z']);
  });
  it('failed items keep their error for the Retry button', () => {
    expect(mergeRequests([{ req: req('a', 1), item: { ...out('a', 'failed'), lastError: 'Village not found' } }], [])[0]).toMatchObject({ local: 'failed', lastError: 'Village not found' });
  });
});

import { hasSize } from '../components/Icon';
describe('Icon size guard', () => {
  it('keeps the default size when no size class is given', () => {
    expect(hasSize('')).toBe(false);
    expect(hasSize('mt-0.5 shrink-0')).toBe(false);
    expect(hasSize('text-green')).toBe(false);
  });
  it('respects explicit sizes', () => {
    expect(hasSize('h-4 w-4')).toBe(true);
    expect(hasSize('mt-1 h-3.5 w-3.5 shrink-0')).toBe(true);
    expect(hasSize('size-6')).toBe(true);
    expect(hasSize('md:h-6 md:w-6')).toBe(true);
  });
});
