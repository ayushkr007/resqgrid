import type { AlertDTO, AlertSeverity, GuidanceDTO, Phase, ProfileKey } from '@resqgrid/contracts';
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

/** Server alert → form. English and Odia cards with the same phase and profile are paired in order. */
export function formFromAlert(a: AlertDTO): AlertForm {
  const groups = new Map<string, { en: GuidanceDTO[]; or: GuidanceDTO[]; phase: Phase; profileKey: ProfileKey }>();
  for (const g of a.guidance) {
    const k = `${g.phase}|${g.profileKey}`;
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
      });
    }
  }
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
