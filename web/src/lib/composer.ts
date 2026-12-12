import type { AlertDTO, AlertSeverity, GuidanceDTO, Lang, Phase, ProfileKey } from '@resqgrid/contracts';
import { fromDatetimeLocal, toDatetimeLocal } from './format';

/** One guidance row in the composer: the same step written in English and Odia side by side. */
export interface GuidanceRow {
  key: string;
  phase: Phase;
  profileKey: ProfileKey;
  en: { title: string; body: string };
  or: { title: string; body: string };
  /** From the server: whether each language's card is an unreviewed AI draft / who reviewed it. */
  status: 'new' | 'reviewed' | 'aiDraft';
  audioUrl?: string;
  /** Server ids of this row's English / Odia cards (absent until saved or drafted). */
  ids?: Partial<Record<Lang, string>>;
  /** At least one card came from the AI draft (stays true after review, for the summary). */
  ai?: boolean;
  /** Who reviewed it, when known. */
  reviewedBy?: string | null;
}

export interface AlertForm {
  source: string;
  severity: AlertSeverity;
  title: string;
  titleOr: string;
  originalText: string;
  issuedAt: string; // datetime-local
  expiresAt: string; // datetime-local
  targets: string[];
  rows: GuidanceRow[];
}

let seq = 0;
export const rowKey = (): string => `row-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export const emptyRow = (phase: Phase = 'before', profileKey: ProfileKey = 'general'): GuidanceRow => ({
  key: rowKey(), phase, profileKey, en: { title: '', body: '' }, or: { title: '', body: '' }, status: 'new',
});

export function blankForm(now: number = Date.now()): AlertForm {
  return {
    source: '', severity: 'warning', title: '', titleOr: '', originalText: '',
    issuedAt: toDatetimeLocal(now), expiresAt: toDatetimeLocal(now + 24 * 3_600_000),
    targets: [], rows: [emptyRow()],
  };
}

const rowStatus = (items: (GuidanceDTO | undefined)[]): GuidanceRow['status'] =>
  items.some((g) => g && g.aiDrafted && !g.reviewedBy) ? 'aiDraft' : items.some((g) => g) ? 'reviewed' : 'new';

/**
 * Server guidance cards → editor rows. English and Odia cards with the same phase and profile are
 * paired in order, so each row shows one step side by side in both languages.
 */
export function rowsFromGuidance(cards: readonly GuidanceDTO[]): GuidanceRow[] {
  const groups = new Map<string, { en: GuidanceDTO[]; or: GuidanceDTO[]; phase: Phase; profileKey: ProfileKey }>();
  for (const g of cards) {
    // AI drafts and human-written cards never share a row, so reviewing one never touches the other.
    const k = `${g.phase}|${g.profileKey}|${g.aiDrafted ? 'ai' : 'human'}`;
    const grp = groups.get(k) ?? { en: [], or: [], phase: g.phase, profileKey: g.profileKey };
    grp[g.lang].push(g);
    groups.set(k, grp);
  }
  const rows: GuidanceRow[] = [];
  for (const grp of groups.values()) {
    const n = Math.max(grp.en.length, grp.or.length);
    for (let i = 0; i < n; i++) {
      const en = grp.en[i];
      const or = grp.or[i];
      rows.push({
        key: rowKey(), phase: grp.phase, profileKey: grp.profileKey,
        en: { title: en?.title ?? '', body: en?.body ?? '' },
        or: { title: or?.title ?? '', body: or?.body ?? '' },
        status: rowStatus([en, or]),
        audioUrl: en?.audioUrl ?? or?.audioUrl ?? undefined,
        ids: { ...(en ? { en: en.id } : {}), ...(or ? { or: or.id } : {}) },
        ai: !!(en?.aiDrafted || or?.aiDrafted),
        reviewedBy: en?.reviewedBy ?? or?.reviewedBy ?? null,
      });
    }
  }
  return rows;
}

/** Server alert → form. */
export function formFromAlert(a: AlertDTO): AlertForm {
  const rows = rowsFromGuidance(a.guidance);
  return {
    source: a.source, severity: a.severity, title: a.title, titleOr: a.titleOr, originalText: a.originalText,
    issuedAt: toDatetimeLocal(a.issuedAt), expiresAt: toDatetimeLocal(a.expiresAt),
    targets: [...a.targetVillageIds], rows: rows.length ? rows : [emptyRow()],
  };
}

export type FormErrors = Partial<Record<'source' | 'title' | 'titleOr' | 'originalText' | 'issuedAt' | 'expiresAt' | 'targets', 'required' | 'targets' | 'expiry'>>
  & { rows?: Record<string, 'incomplete'> };

/** Client-side checks that mirror CreateAlertReq, so most mistakes show before saving. */
export function validateForm(f: AlertForm): FormErrors {
  const e: FormErrors = {};
  for (const k of ['source', 'title', 'titleOr', 'originalText'] as const) if (!f[k].trim()) e[k] = 'required';
  const issued = fromDatetimeLocal(f.issuedAt);
  const expires = fromDatetimeLocal(f.expiresAt);
  if (Number.isNaN(issued)) e.issuedAt = 'required';
  if (Number.isNaN(expires)) e.expiresAt = 'required';
  else if (!Number.isNaN(issued) && expires <= issued) e.expiresAt = 'expiry';
  if (f.targets.length === 0) e.targets = 'targets';
  for (const r of f.rows) {
    for (const lang of ['en', 'or'] as const) {
      const { title, body } = r[lang];
      if ((title.trim() === '') !== (body.trim() === '')) (e.rows ??= {})[r.key] = 'incomplete';
    }
  }
  return e;
}

export const hasErrors = (e: FormErrors): boolean => Object.keys(e).some((k) => k !== 'rows') || Object.keys(e.rows ?? {}).length > 0;

/** Form → CreateAlertReq body. Each filled language of each row becomes one guidance card. */
export function toRequest(f: AlertForm) {
  const guidance = f.rows.flatMap((r) =>
    (['en', 'or'] as const)
      .filter((lang) => r[lang].title.trim() && r[lang].body.trim())
      .map((lang) => ({
        phase: r.phase, profileKey: r.profileKey, lang,
        title: r[lang].title.trim(), body: r[lang].body.trim(),
        ...(r.audioUrl ? { audioUrl: r.audioUrl } : {}),
      })),
  );
  return {
    source: f.source.trim(),
    severity: f.severity,
    title: f.title.trim(),
    titleOr: f.titleOr.trim(),
    originalText: f.originalText.trim(),
    issuedAt: fromDatetimeLocal(f.issuedAt),
    expiresAt: fromDatetimeLocal(f.expiresAt),
    targetVillageIds: [...f.targets],
    guidance,
  };
}

/** A row nobody has written in yet (replaced when AI drafts arrive). */
export const isBlankRow = (r: GuidanceRow): boolean =>
  r.status === 'new' && !r.en.title.trim() && !r.en.body.trim() && !r.or.title.trim() && !r.or.body.trim();

/** AI rows in the editor and how many still need a person to review them. */
export function aiSummary(rows: readonly GuidanceRow[]): { total: number; pending: number } {
  const ai = rows.filter((r) => r.ai || r.status === 'aiDraft');
  return { total: ai.length, pending: ai.filter((r) => r.status === 'aiDraft').length };
}

/** The Collector cannot approve (and the draft should not be re-saved) while AI drafts are unreviewed. */
export const approveBlocked = (rows: readonly GuidanceRow[]): boolean => rows.some((r) => r.status === 'aiDraft');

/**
 * One PUT /guidance/:id body per saved card of the row, with the text as currently edited.
 * Returns an error when a saved card's text was emptied (a reviewed card needs a title and text).
 */
export function reviewRequests(r: GuidanceRow):
  { ok: true; items: { id: string; body: { phase: Phase; profileKey: ProfileKey; lang: Lang; title: string; body: string; audioUrl?: string } }[] }
  | { ok: false; lang: Lang } {
  const items = [];
  for (const lang of ['en', 'or'] as const) {
    const id = r.ids?.[lang];
    if (!id) continue;
    const title = r[lang].title.trim();
    const body = r[lang].body.trim();
    if (!title || !body) return { ok: false, lang };
    items.push({ id, body: { phase: r.phase, profileKey: r.profileKey, lang, title, body, ...(r.audioUrl ? { audioUrl: r.audioUrl } : {}) } });
  }
  return { ok: true, items };
}
