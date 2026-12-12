import {
  canSosTransition, CONTROL_ROLES, SOS_PRIORITY, SOS_TYPE,
  type Lang, type Role, type SosDTO, type SosPriority, type SosStatus, type SosType,
} from '@resqgrid/contracts';
import { formatDistance } from '../../lib/geo';

/** Buttons A4 may show. Derived only from the contracts state machine and the user's role. */
export type TriageAction = 'verify' | 'duplicate' | 'assign' | 'verifyAssign' | 'escalate';

/** Only DEOC and Block officers act on SOS requests; the Collector sees A4 read-only. */
export const TRIAGE_ROLES: readonly Role[] = ['deoc_officer', 'block_officer'];

export function canTriage(role: Role | undefined | null): boolean {
  return !!role && TRIAGE_ROLES.includes(role);
}

export function legalActions(status: SosStatus, role: Role | undefined | null): TriageAction[] {
  if (!canTriage(role)) return [];
  const out: TriageAction[] = [];
  if (canSosTransition(status, 'verified')) out.push('verify');
  // "Verify and assign": verify first (received → verified), then verified → assigned.
  if (canSosTransition(status, 'verified') && canSosTransition('verified', 'assigned')) out.push('verifyAssign');
  if (canSosTransition(status, 'assigned')) out.push('assign');
  if (canSosTransition(status, 'duplicate')) out.push('duplicate');
  if (canSosTransition(status, 'escalated')) out.push('escalate');
  return out;
}

/** Control-room roles that may open A4 at all (Collector included, read-only). */
export const canViewTriage = (role: Role | undefined | null): boolean =>
  !!role && (CONTROL_ROLES as readonly Role[]).includes(role);

const PRIORITY_RANK: Record<SosPriority, number> = { critical: 0, high: 1, normal: 2, low: 3 };

/** Queue order: most urgent first, then the one waiting longest. */
export function sortQueue<T extends Pick<SosDTO, 'priority' | 'receivedAt'>>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.receivedAt - b.receivedAt);
}

/** "12 min" / "2 h 5 min" waiting since `fromMs`. */
export function waiting(fromMs: number, now: number, lang: Lang): string {
  const min = Math.max(0, Math.floor((now - fromMs) / 60_000));
  const u = lang === 'or' ? { m: 'ମିନିଟ', h: 'ଘଣ୍ଟା' } : { m: 'min', h: 'h' };
  if (min < 1) return lang === 'or' ? '<1 ମିନିଟ' : '<1 min';
  if (min < 60) return `${min} ${u.m}`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h} ${u.h} ${rest} ${u.m}` : `${h} ${u.h}`;
}

/** Volunteer distance from the API (metres) → "350 m" / "1.2 km"; null → empty. */
export function distanceLabel(distanceM: number | null): string {
  return distanceM === null ? '' : formatDistance(distanceM / 1000);
}

// ── "Log a phone request" form ────────────────────────────────────────────────
export interface PhoneRequestForm {
  villageId: string;
  phone: string;
  type: SosType | '';
  people: string;
  vulnerability: { elderly: boolean; disability: boolean; pregnant: boolean; children: boolean };
  note: string;
}

export const emptyPhoneRequest = (): PhoneRequestForm => ({
  villageId: '', phone: '', type: '', people: '1',
  vulnerability: { elderly: false, disability: false, pregnant: false, children: false }, note: '',
});

/** Field → i18n key of the error. Empty object = valid. */
export function validatePhoneRequest(f: PhoneRequestForm): Partial<Record<'villageId' | 'phone' | 'type' | 'people' | 'note', string>> {
  const e: Partial<Record<'villageId' | 'phone' | 'type' | 'people' | 'note', string>> = {};
  if (!f.villageId) e.villageId = 'triage.phone.villageRequired';
  const digits = f.phone.replace(/\D/g, '');
  if (f.phone.trim() && !/^[6-9]\d{9}$/.test(digits)) e.phone = 'triage.phone.callerInvalid';
  if (!f.type || !(SOS_TYPE as readonly string[]).includes(f.type)) e.type = 'triage.phone.typeRequired';
  const n = Number(f.people);
  if (!Number.isInteger(n) || n < 1 || n > 200) e.people = 'triage.phone.peopleInvalid';
  if (f.note.trim().length > 500) e.note = 'triage.phone.noteTooLong';
  return e;
}

/** Normalised 10-digit phone (or undefined when left empty). */
export const normalisePhone = (s: string): string | undefined => {
  const d = s.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  return d ? d : undefined;
};

export const isPriority = (s: string): s is SosPriority => (SOS_PRIORITY as readonly string[]).includes(s);
