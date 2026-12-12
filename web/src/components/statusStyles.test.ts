import { describe, expect, it } from 'vitest';
import { ACK_COVERAGE_STATUS, ALERT_STATUS, SHELTER_STATUS, SOS_STATUS, TASK_STATUS } from '@resqgrid/contracts';
import en from '../i18n/en.json';
import { STATUS_TONES, TONES, statusLabelKey, type StatusKind } from './statusStyles';

const ALL: [StatusKind, readonly string[]][] = [
  ['sos', SOS_STATUS], ['task', TASK_STATUS], ['shelter', SHELTER_STATUS], ['alert', ALERT_STATUS],
  ['ack', ACK_COVERAGE_STATUS], ['sync', ['pending_sync']],
];

const lookup = (path: string): unknown => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], en);

describe('StatusChip colour map', () => {
  for (const [kind, statuses] of ALL) {
    it(`every ${kind} status has a tone and an English label`, () => {
      for (const s of statuses) {
        const tone = STATUS_TONES[kind][s];
        expect(tone, `${kind}.${s}`).toBeDefined();
        expect(TONES[tone!]).toBeTruthy();
        expect(typeof lookup(statusLabelKey(kind, s)), statusLabelKey(kind, s)).toBe('string');
      }
    });
  }
  it('stale shelters read "Not verified recently"', () => {
    expect(lookup(statusLabelKey('shelter', 'stale'))).toBe('Not verified recently');
  });
});
