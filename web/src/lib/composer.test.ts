import { describe, expect, it } from 'vitest';
import { CreateAlertReq } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';
import { blankForm, emptyRow, formFromAlert, hasErrors, toRequest, validateForm } from './composer';

describe('alert composer mapping', () => {
  it('a blank form is invalid until required fields and targets are set', () => {
    const e = validateForm(blankForm());
    expect(e.source).toBe('required');
    expect(e.targets).toBe('targets');
    expect(hasErrors(e)).toBe(true);
  });

  it('expiry must be after issue time', () => {
    const f = { ...blankForm(), issuedAt: '2026-12-12T10:00', expiresAt: '2026-12-12T09:00' };
    expect(validateForm(f).expiresAt).toBe('expiry');
  });

  it('a row with a title but no body is incomplete', () => {
    const row = { ...emptyRow(), en: { title: 'Go', body: '' } };
    const e = validateForm({ ...blankForm(), rows: [row] });
    expect(e.rows?.[row.key]).toBe('incomplete');
  });

  it('server alert → form → request round-trips and passes the contract', () => {
    const form = formFromAlert(fixtures.getAlert);
    // fixture: general/before EN+OR pair, fisherfolk EN, elderly EN → 3 rows
    expect(form.rows).toHaveLength(3);
    expect(form.rows[0]!.en.title).toBeTruthy();
    expect(form.rows[0]!.or.title).toBeTruthy();
    const body = toRequest(form);
    expect(body.guidance).toHaveLength(fixtures.getAlert.guidance.length);
    expect(body.targetVillageIds).toEqual(fixtures.getAlert.targetVillageIds);
    expect(CreateAlertReq.safeParse(body).success).toBe(true);
  });

  it('empty language halves are not sent', () => {
    const f = { ...blankForm(), rows: [{ ...emptyRow(), en: { title: 'A', body: 'B' } }] };
    expect(toRequest(f).guidance).toEqual([{ phase: 'before', profileKey: 'general', lang: 'en', title: 'A', body: 'B' }]);
  });

  it('unreviewed AI drafts are flagged on the row', () => {
    const a = { ...fixtures.getAlert, guidance: [{ ...fixtures.getAlert.guidance[0]!, aiDrafted: true, reviewedBy: null, reviewedAt: null }] };
    expect(formFromAlert(a).rows[0]!.status).toBe('aiDraft');
  });
});
