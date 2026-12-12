import { describe, expect, it } from 'vitest';
import type { GuidanceDTO } from '@resqgrid/contracts';
import { aiSummary, approveBlocked, emptyRow, isBlankRow, reviewRequests, rowsFromGuidance, type GuidanceRow } from './composer';
import { nudgeOutstanding } from './nudge';
import { pickVoice, speechText } from './speech';

const card = (p: Partial<GuidanceDTO> & Pick<GuidanceDTO, 'id' | 'lang'>): GuidanceDTO => ({
  alertId: 'a1', phase: 'before', profileKey: 'general', title: 'T', body: 'B', audioUrl: null,
  aiDrafted: false, reviewedBy: 'DEOC', reviewedAt: 1, ...p,
});

describe('AI drafts in the composer', () => {
  const human = rowsFromGuidance([card({ id: 'h-en', lang: 'en' }), card({ id: 'h-or', lang: 'or' })]);
  const drafts = rowsFromGuidance([
    card({ id: 'a1-en', lang: 'en', profileKey: 'fisherfolk', aiDrafted: true, reviewedBy: null, reviewedAt: null }),
    card({ id: 'a1-or', lang: 'or', profileKey: 'fisherfolk', aiDrafted: true, reviewedBy: null, reviewedAt: null }),
    card({ id: 'a2-en', lang: 'en', profileKey: 'elderly', aiDrafted: true, reviewedBy: null, reviewedAt: null }),
  ]);

  it('pairs English and Odia cards into one row and keeps their ids', () => {
    expect(human).toHaveLength(1);
    expect(human[0]!.ids).toEqual({ en: 'h-en', or: 'h-or' });
    expect(human[0]!.status).toBe('reviewed');
    expect(human[0]!.ai).toBe(false);
    expect(drafts).toHaveLength(2);
    expect(drafts.every((r) => r.status === 'aiDraft' && r.ai)).toBe(true);
  });

  it('counts AI rows still needing review; human rows do not count', () => {
    expect(aiSummary([...human, ...drafts])).toEqual({ total: 2, pending: 2 });
    const oneDone = [...human, { ...drafts[0]!, status: 'reviewed' as const }, drafts[1]!];
    expect(aiSummary(oneDone)).toEqual({ total: 2, pending: 1 });
    expect(approveBlocked(oneDone)).toBe(true);
    const allDone = oneDone.map((r) => ({ ...r, status: 'reviewed' as const }));
    expect(aiSummary(allDone)).toEqual({ total: 2, pending: 0 });
    expect(approveBlocked(allDone)).toBe(false);
    expect(approveBlocked(human)).toBe(false);
  });

  it('builds one review request per saved card with the edited text', () => {
    const edited: GuidanceRow = { ...drafts[0]!, en: { title: ' Boats ashore ', body: 'Now.' } };
    const plan = reviewRequests(edited);
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.items.map((i) => i.id)).toEqual(['a1-en', 'a1-or']);
      expect(plan.items[0]!.body).toMatchObject({ lang: 'en', title: 'Boats ashore', body: 'Now.', profileKey: 'fisherfolk', phase: 'before' });
    }
  });

  it('refuses to review a saved card whose text was emptied', () => {
    const emptied: GuidanceRow = { ...drafts[0]!, or: { title: '', body: '' } };
    expect(reviewRequests(emptied)).toEqual({ ok: false, lang: 'or' });
  });

  it('never pairs a human card with an AI card of the same profile', () => {
    const rows = rowsFromGuidance([
      card({ id: 'h-en', lang: 'en', profileKey: 'fisherfolk' }),
      card({ id: 'ai-en', lang: 'en', profileKey: 'fisherfolk', aiDrafted: true, reviewedBy: null, reviewedAt: null }),
      card({ id: 'ai-or', lang: 'or', profileKey: 'fisherfolk', aiDrafted: true, reviewedBy: null, reviewedAt: null }),
    ]);
    expect(rows.map((r) => r.ids)).toEqual([{ en: 'h-en' }, { en: 'ai-en', or: 'ai-or' }]);
    expect(aiSummary(rows)).toEqual({ total: 1, pending: 1 });
  });

  it('an untouched new row is blank and gets replaced by drafts', () => {
    expect(isBlankRow(emptyRow())).toBe(true);
    expect(isBlankRow(human[0]!)).toBe(false);
  });
});

describe('speech voice selection', () => {
  const v = (lang: string, name = lang, isDefault = false) => ({ lang, name, default: isDefault });

  it('prefers an exact Indian-locale match', () => {
    expect(pickVoice([v('en-US'), v('en-IN'), v('or-IN')], 'en')?.lang).toBe('en-IN');
    expect(pickVoice([v('hi-IN'), v('or-IN')], 'or')?.lang).toBe('or-IN');
  });

  it('accepts Android-style underscores and a bare language tag', () => {
    expect(pickVoice([v('or_IN')], 'or')?.lang).toBe('or_IN');
    expect(pickVoice([v('or')], 'or')?.lang).toBe('or');
  });

  it('falls back to any voice of the same language, default first', () => {
    expect(pickVoice([v('en-GB', 'a'), v('en-US', 'b', true)], 'en')?.name).toBe('b');
    expect(pickVoice([v('or-Orya-IN')], 'or')?.lang).toBe('or-Orya-IN');
  });

  it('returns null when the phone has no voice for the language', () => {
    expect(pickVoice([v('en-US'), v('hi-IN')], 'or')).toBeNull();
    expect(pickVoice([], 'en')).toBeNull();
  });

  it('reads the title then the body', () => {
    expect(speechText(' Go now ', 'Take water. ')).toBe('Go now. Take water.');
  });
});

describe('shelter nudge', () => {
  it('is outstanding only when asked after the last verification', () => {
    expect(nudgeOutstanding({ lastNudgedAt: null, lastVerifiedAt: 100 })).toBe(false);
    expect(nudgeOutstanding({ lastNudgedAt: 200, lastVerifiedAt: 100 })).toBe(true);
    expect(nudgeOutstanding({ lastNudgedAt: 200, lastVerifiedAt: null })).toBe(true);
    expect(nudgeOutstanding({ lastNudgedAt: 200, lastVerifiedAt: 300 })).toBe(false);
  });
});
