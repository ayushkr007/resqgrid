import {
  computeShelterStatus, ValidationError, type JurisdictionType, type SitrepRes, type SosStatus, type SosType,
  type SosSource, type SupplyStatus,
} from '@resqgrid/contracts';
import type { z } from 'zod';
import type { AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { areaName, villageIdsIn, type AreaRef } from '../../services/jurisdiction';
import { istTime, minutesBetween } from '../../services/time';
import { areaForStaff, coverageFor } from '../acknowledgements/ack.service';
import { plural, shortAlertTitle, sosTitle, supplyProblems, SOS_STATUS_LABEL, SOS_TYPE_LABEL } from './labels';

type Sitrep = z.input<typeof SitrepRes>;

const MAX_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** "Puri district", "Brahmagiri block", "Arakhakuda GP", "Arakhakuda village". */
function areaLabel(db: AppContext['db'], area: AreaRef): string {
  const name = areaName(db, area);
  if (area.type === 'gp') return /\bGP\b/.test(name) ? name : `${name} GP`;
  return `${name} ${area.type}`;
}

/** "Arakhakuda (2), Puri village B (1)" */
function byVillage(names: string[]): string {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts].map(([n, c]) => `${n} (${c})`).join(', ');
}

interface SosLite {
  id: string; type: SosType; people_count: number; status: SosStatus; source: SosSource; village_name: string;
  received_at: number; verified_at: number | null; assigned_at: number | null; resolved_at: number | null;
  escalated_to: 'collector' | 'seoc' | null; escalation_reason: string | null; assignee_name: string | null;
}

/**
 * A one-page situation report for a time window, in plain sentences an officer can read aloud.
 * verified = confirmed facts; unverified = reports not yet checked; pending = what still needs action.
 */
export function buildSitrep(ctx: AppContext, actor: StaffActor, req: { jurisdictionId: string; jurisdictionType: JurisdictionType; from: number; to: number }, now = Date.now()): Sitrep {
  const { db } = ctx;
  const area = areaForStaff(db, actor, req.jurisdictionId); // NOT_FOUND unknown, FORBIDDEN outside
  if (area.type !== req.jurisdictionType) {
    throw new ValidationError(`That id is a ${area.type}, not a ${req.jurisdictionType}`, { jurisdictionType: `must be ${area.type}` });
  }
  if (req.to - req.from > MAX_WINDOW_MS) throw new ValidationError('The report window can be at most 7 days', { to: 'at most 7 days after from' });
  const { from, to } = req;

  const villageIds = villageIdsIn(db, area);
  const inList = villageIds.map(() => '?').join(',') || "''";
  const villageName = new Map((db.prepare(`SELECT id, name FROM villages WHERE id IN (${inList})`).all(...villageIds) as { id: string; name: string }[]).map((v) => [v.id, v.name]));

  const verified: string[] = [];
  const unverified: string[] = [];
  const pending: string[] = [];

  // ── alerts published in the window ──
  const published = db.prepare(`
    SELECT a.id, a.title, l.created_at AS published_at FROM audit_log l JOIN alerts a ON a.id = l.entity_id
    WHERE l.entity_type = 'alert' AND l.action = 'alert.publish' AND l.created_at BETWEEN ? AND ?
      AND a.id IN (SELECT alert_id FROM alert_targets WHERE village_id IN (${inList}))
    ORDER BY l.created_at`).all(from, to, ...villageIds) as { id: string; title: string; published_at: number }[];
  const targetsInArea = (alertId: string) => (db.prepare('SELECT village_id FROM alert_targets WHERE alert_id = ?').all(alertId) as { village_id: string }[])
    .map((t) => villageName.get(t.village_id)).filter((n): n is string => !!n);
  for (const a of published) {
    const names = targetsInArea(a.id);
    verified.push(`Warning published at ${istTime(a.published_at)}: ${a.title}, to ${plural(names.length, 'village')} (${names.join(', ')}).`);
  }

  // ── acknowledgement coverage: alerts published in the window plus any alert still active ──
  const active = db.prepare(`
    SELECT id, title FROM alerts WHERE status = 'published' AND expires_at > ?
      AND id IN (SELECT alert_id FROM alert_targets WHERE village_id IN (${inList}))
    ORDER BY published_at DESC`).all(now, ...villageIds) as { id: string; title: string }[];
  const coverageAlerts = new Map<string, string>();
  for (const a of [...published, ...active]) coverageAlerts.set(a.id, a.title);
  for (const [alertId, title] of coverageAlerts) {
    const cov = coverageFor(db, alertId, villageIds);
    if (cov.length === 0) continue;
    const acked = cov.filter((c) => c.status !== 'pending');
    const details = [
      ...cov.filter((c) => c.status === 'acknowledged').map((c) => `${c.villageName} confirmed by volunteer`),
      ...cov.filter((c) => c.status === 'citizens_only').map((c) => `${c.villageName} ${plural(c.citizenCount, 'citizen')} only`),
    ];
    verified.push(`${shortAlertTitle(title)}: ${acked.length} of ${plural(cov.length, 'village')} acknowledged${details.length ? ` (${details.join('; ')})` : ''}.`);
  }

  // ── SOS ──
  const sos = db.prepare(`
    SELECT s.id, s.type, s.people_count, s.status, s.source, v.name AS village_name, s.received_at, s.verified_at,
           s.assigned_at, s.resolved_at, s.escalated_to, s.escalation_reason,
           (SELECT u.name FROM tasks t JOIN users u ON u.id = t.assignee_user_id WHERE t.sos_id = s.id ORDER BY t.created_at DESC LIMIT 1) AS assignee_name
    FROM sos_requests s JOIN villages v ON v.id = s.village_id
    WHERE s.village_id IN (${inList}) AND s.received_at <= ?
    ORDER BY s.received_at`).all(...villageIds, to) as SosLite[];
  const inWin = (t: number | null) => t !== null && t >= from && t <= to;

  const resolvedIn = sos.filter((s) => s.status === 'resolved' && inWin(s.resolved_at));
  const assignedIn = sos.filter((s) => inWin(s.assigned_at));
  const verifiedIn = sos.filter((s) => inWin(s.verified_at));
  if (resolvedIn.length || assignedIn.length || verifiedIn.length) {
    const med = median(assignedIn.map((s) => (s.assigned_at! - s.received_at) / 60_000));
    const parts = [
      `${plural(resolvedIn.length, 'SOS', 'SOS')} resolved${resolvedIn.length ? ` in ${byVillage(resolvedIn.map((s) => s.village_name))}` : ''}`,
      `${assignedIn.length} assigned to volunteers`,
      `${verifiedIn.length} verified`,
    ];
    verified.push(`${parts.join(', ')}${med !== null ? `; median time to assign ${Math.round(med)} min` : ''}.`);
  }

  // ── shelters ──
  const shelters = db.prepare(`
    SELECT s.id, s.name, s.capacity, s.occupancy, s.supplies_json, s.last_verified_at FROM shelters s
    WHERE s.village_id IN (${inList}) ORDER BY s.name`).all(...villageIds) as
    { id: string; name: string; capacity: number; occupancy: number; supplies_json: string | null; last_verified_at: number | null }[];
  for (const s of shelters) {
    if (!inWin(s.last_verified_at)) continue;
    const problems = supplyProblems(s.supplies_json ? (JSON.parse(s.supplies_json) as Record<string, SupplyStatus>) : null);
    verified.push(`${s.name}: ${s.occupancy} of ${s.capacity} people, verified at ${istTime(s.last_verified_at!)}${problems ? `; ${problems}` : ''}.`);
  }

  // ── unverified: reports nobody has checked yet ──
  const waiting = sos.filter((s) => s.status === 'received');
  if (waiting.length) {
    const list = waiting.map((s) => `${SOS_TYPE_LABEL[s.type]}, ${s.village_name}, ${minutesBetween(s.received_at, now)} min waiting`).join('; ');
    unverified.push(`${plural(waiting.length, 'SOS', 'SOS')} awaiting verification: ${list}.`);
  }
  const guests = sos.filter((s) => s.source === 'citizen_guest' && s.received_at >= from);
  if (guests.length) {
    unverified.push(`${guests.length} SOS from a guest device without a verified number (${byVillage(guests.map((s) => s.village_name))}).`);
  }

  // ── pending: what still needs action ──
  for (const a of active) {
    const missing = coverageFor(db, a.id, villageIds).filter((c) => c.status === 'pending').map((c) => c.villageName);
    if (missing.length) pending.push(`${shortAlertTitle(a.title)}: no acknowledgement yet from ${missing.join(', ')}.`);
  }
  for (const s of sos.filter((x) => x.status === 'verified' || x.status === 'assigned' || x.status === 'in_progress')) {
    pending.push(`${sosTitle(s.type, s.people_count)}, ${s.village_name}: ${SOS_STATUS_LABEL[s.status]}${s.assignee_name ? ` (${s.assignee_name})` : ''}, open ${minutesBetween(s.received_at, now)} min.`);
  }
  for (const s of sos.filter((x) => x.status === 'escalated')) {
    const where = s.escalated_to === 'seoc' ? 'routed to SEOC' : s.escalated_to === 'collector' ? 'escalated to the Collector' : 'escalated by the volunteer';
    pending.push(`${sosTitle(s.type, s.people_count)}, ${s.village_name}: ${where}${s.escalation_reason ? ` (${s.escalation_reason})` : ''} — awaiting decision.`);
  }
  for (const s of shelters) {
    if (computeShelterStatus({ occupancy: s.occupancy, capacity: s.capacity, lastVerifiedAt: s.last_verified_at }, now) !== 'stale') continue;
    pending.push(s.last_verified_at === null
      ? `${s.name}: never verified.`
      : `${s.name}: not verified since ${istTime(s.last_verified_at)} (${Math.floor(minutesBetween(s.last_verified_at, now) / 60)} h ago).`);
  }
  const needs = db.prepare(`
    SELECT n.item, n.quantity, s.name AS shelter_name FROM shelter_needs n JOIN shelters s ON s.id = n.shelter_id
    WHERE n.status = 'open' AND s.village_id IN (${inList}) ORDER BY n.created_at`).all(...villageIds) as { item: string; quantity: number; shelter_name: string }[];
  for (const n of needs) pending.push(`${n.shelter_name} needs ${n.quantity} ${n.item}.`);

  // ── officers: staff who acted on things in this area during the window ──
  const officers = db.prepare(`
    SELECT u.name, u.role, COUNT(*) AS actions FROM audit_log l JOIN users u ON u.id = l.actor_user_id
    WHERE l.actor_kind = 'staff' AND l.created_at BETWEEN ? AND ?
      AND ((l.entity_type = 'alert' AND l.entity_id IN (SELECT alert_id FROM alert_targets WHERE village_id IN (${inList})))
        OR (l.entity_type = 'ack' AND l.entity_id IN (SELECT id FROM acknowledgements WHERE village_id IN (${inList})))
        OR (l.entity_type = 'sos' AND l.entity_id IN (SELECT id FROM sos_requests WHERE village_id IN (${inList})))
        OR (l.entity_type = 'task' AND l.entity_id IN (SELECT id FROM tasks WHERE village_id IN (${inList})))
        OR (l.entity_type = 'shelter' AND l.entity_id IN (SELECT id FROM shelters WHERE village_id IN (${inList}))))
    GROUP BY u.id ORDER BY actions DESC, u.name`).all(from, to, ...villageIds, ...villageIds, ...villageIds, ...villageIds, ...villageIds) as
    { name: string; role: string; actions: number }[];

  return { jurisdiction: areaLabel(db, area), from, to, verified, unverified, pending, officers, generatedAt: now };
}
