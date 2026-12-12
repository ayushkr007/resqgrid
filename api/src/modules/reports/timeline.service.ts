import { NotFoundError, ValidationError, type TimelineKind } from '@resqgrid/contracts';
import type { z } from 'zod';
import type { TimelineRes } from '@resqgrid/contracts';
import type { AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { maskPhone } from '../../db/mappers';
import { auditActorName } from '../../services/audit';
import { isWithin, staffArea } from '../../services/jurisdiction';
import { plural, sosTitle, supplyProblems, SOS_TYPE_LABEL } from './labels';
import type { SosType, SupplyStatus } from '@resqgrid/contracts';

type Entry = z.input<typeof TimelineRes>['entries'][number];

const DAY_MS = 24 * 60 * 60 * 1000;
/** Citizen acknowledgements of one alert within this window become one timeline line. */
export const ACK_BUCKET_MS = 15 * 60 * 1000;

interface AuditRow {
  id: string; actor_kind: string; action: string; entity_type: string; entity_id: string;
  after_json: string | null; created_at: number; user_name: string | null; citizen_phone: string | null;
}

const AUDIT_SELECT = `
  SELECT l.id, l.actor_kind, l.action, l.entity_type, l.entity_id, l.after_json, l.created_at,
         u.name AS user_name, c.phone AS citizen_phone
  FROM audit_log l
  LEFT JOIN users u ON u.id = l.actor_user_id
  LEFT JOIN citizens c ON c.id = l.actor_citizen_id`;

const afterOf = (r: AuditRow): Record<string, unknown> => (r.after_json ? (JSON.parse(r.after_json) as Record<string, unknown>) : {});

/** Resolves the window: default is the 24 h before `to` (default now). */
export function timelineWindow(from: number | undefined, to: number | undefined, now = Date.now()): { from: number; to: number } {
  const end = to ?? now;
  const start = from ?? end - DAY_MS;
  if (start > end) throw new ValidationError('"from" must be before "to"', { from: 'must be before to' });
  return { from: start, to: end };
}

/**
 * Everything that happened in one village, oldest first: warnings, acknowledgements, SOS steps,
 * volunteer progress and shelter updates. Built from the audit log plus the acknowledgement table.
 */
export function villageTimeline(ctx: AppContext, actor: StaffActor, villageId: string, q: { from?: number; to?: number }) {
  const { db } = ctx;
  const village = db.prepare('SELECT id, name FROM villages WHERE id = ?').get(villageId) as { id: string; name: string } | undefined;
  if (!village || !isWithin(db, staffArea(actor), { type: 'village', id: villageId })) throw new NotFoundError('Village not found');
  const { from, to } = timelineWindow(q.from, q.to);
  const entries: Entry[] = [];
  const name = (r: AuditRow) => auditActorName(r, maskPhone);

  // ── warnings published / cancelled for this village ──
  const alertRows = db.prepare(`${AUDIT_SELECT}
    WHERE l.entity_type = 'alert' AND l.action IN ('alert.publish', 'alert.cancel')
      AND l.entity_id IN (SELECT alert_id FROM alert_targets WHERE village_id = ?)
      AND l.created_at BETWEEN ? AND ?`).all(villageId, from, to) as AuditRow[];
  const alertTitle = db.prepare('SELECT title FROM alerts WHERE id = ?');
  for (const r of alertRows) {
    const title = (alertTitle.get(r.entity_id) as { title: string } | undefined)?.title ?? 'Alert';
    const published = r.action === 'alert.publish';
    const reason = afterOf(r).reason;
    entries.push({
      id: r.id, at: r.created_at, kind: published ? 'alert.published' : 'alert.cancelled',
      title: published ? `Warning published: ${title}` : `Warning cancelled: ${title}${typeof reason === 'string' ? ` (${reason})` : ''}`,
      actorName: name(r), entityType: 'alert', entityId: r.entity_id,
    });
  }

  // ── acknowledgements: citizens grouped per alert per 15 minutes, volunteers one by one ──
  const acks = db.prepare(`
    SELECT a.id, a.alert_id, a.source, a.created_at, u.name AS user_name
    FROM acknowledgements a LEFT JOIN users u ON u.id = a.user_id
    WHERE a.village_id = ? AND a.created_at BETWEEN ? AND ?
    ORDER BY a.created_at, a.id`).all(villageId, from, to) as { id: string; alert_id: string; source: 'citizen' | 'volunteer'; created_at: number; user_name: string | null }[];
  const buckets = new Map<string, { at: number; count: number; alertId: string }>();
  for (const a of acks) {
    if (a.source === 'volunteer') {
      entries.push({
        id: a.id, at: a.created_at, kind: 'ack', title: `Village confirmed by ${a.user_name ?? 'volunteer'}`,
        actorName: a.user_name ?? 'Volunteer', entityType: 'alert', entityId: a.alert_id,
      });
      continue;
    }
    const key = `${a.alert_id}:${Math.floor(a.created_at / ACK_BUCKET_MS)}`;
    const b = buckets.get(key);
    if (b) b.count++;
    else buckets.set(key, { at: a.created_at, count: 1, alertId: a.alert_id });
  }
  for (const [key, b] of buckets) {
    entries.push({
      id: `ack-${key.replace(':', '-')}`, at: b.at, kind: 'ack', title: `${plural(b.count, 'citizen')} acknowledged`,
      actorName: 'Citizens', entityType: 'alert', entityId: b.alertId,
    });
  }

  // ── SOS steps ──
  const sosInfo = db.prepare('SELECT type, people_count FROM sos_requests WHERE id = ?');
  const userName = db.prepare('SELECT name FROM users WHERE id = ?');
  const sosRows = db.prepare(`${AUDIT_SELECT}
    WHERE l.entity_type = 'sos' AND l.entity_id IN (SELECT id FROM sos_requests WHERE village_id = ?)
      AND l.created_at BETWEEN ? AND ?`).all(villageId, from, to) as AuditRow[];
  for (const r of sosRows) {
    const s = sosInfo.get(r.entity_id) as { type: SosType; people_count: number } | undefined;
    if (!s) continue;
    const label = sosTitle(s.type, s.people_count);
    const after = afterOf(r);
    let kind: TimelineKind | null = null;
    let title = '';
    switch (r.action) {
      case 'sos.create': kind = 'sos.received'; title = `${label} received`; break;
      case 'sos.verify': kind = 'sos.verified'; title = `${label} verified`; break;
      case 'sos.assign': {
        const vol = typeof after.volunteerUserId === 'string' ? (userName.get(after.volunteerUserId) as { name: string } | undefined)?.name : undefined;
        kind = 'sos.assigned'; title = `${SOS_TYPE_LABEL[s.type]} SOS assigned to ${vol ?? 'a volunteer'}`; break;
      }
      case 'sos.escalate': {
        const reason = typeof after.reason === 'string' ? `: ${after.reason}` : '';
        kind = 'sos.escalated';
        title = after.to === 'seoc' ? `${label} routed to SEOC${reason}`
          : after.to === 'collector' ? `${label} escalated to Collector${reason}`
          : `${label} escalated by the volunteer`;
        break;
      }
      case 'sos.resolve': kind = 'sos.resolved'; title = `${label} resolved`; break;
      case 'sos.duplicate': kind = 'sos.resolved'; title = `${label} closed as a duplicate`; break;
      default: break; // sos.in_progress is shown by the volunteer's "accepted" step
    }
    if (kind) entries.push({ id: r.id, at: r.created_at, kind, title, actorName: name(r), entityType: 'sos', entityId: r.entity_id });
  }

  // ── volunteer progress (steps not already shown as SOS steps) ──
  const TASK_TITLE: Record<string, string> = {
    'task.accepted': 'Volunteer accepted', 'task.on_the_way': 'Volunteer on the way', 'task.reached': 'Volunteer reached',
    'task.needs_help': 'Volunteer needs more help', 'task.escalated': 'Volunteer escalated the task',
  };
  const taskRows = db.prepare(`${AUDIT_SELECT}
    JOIN tasks t ON t.id = l.entity_id
    WHERE l.entity_type = 'task' AND t.village_id = ? AND l.created_at BETWEEN ? AND ?`).all(villageId, from, to) as AuditRow[];
  const taskSos = db.prepare('SELECT sos_id, title FROM tasks WHERE id = ?');
  for (const r of taskRows) {
    const t = taskSos.get(r.entity_id) as { sos_id: string | null; title: string };
    let title = TASK_TITLE[r.action];
    if (!title && r.action === 'task.resolved' && t.sos_id === null) title = 'Volunteer resolved the task';
    if (!title) continue;
    entries.push({ id: r.id, at: r.created_at, kind: 'task.update', title: `${title}: ${t.title}`, actorName: name(r), entityType: 'task', entityId: r.entity_id });
  }

  // ── shelter updates ──
  const shelterRows = db.prepare(`${AUDIT_SELECT}
    JOIN shelters s ON s.id = l.entity_id
    WHERE l.entity_type = 'shelter' AND l.action = 'shelter.update' AND s.village_id = ? AND l.created_at BETWEEN ? AND ?`)
    .all(villageId, from, to) as AuditRow[];
  const shelterInfo = db.prepare('SELECT name, capacity FROM shelters WHERE id = ?');
  for (const r of shelterRows) {
    const sh = shelterInfo.get(r.entity_id) as { name: string; capacity: number };
    const after = afterOf(r) as { occupancy?: number; supplies?: Record<string, SupplyStatus>; newNeed?: { item: string; quantity: number } | null };
    const problems = supplyProblems(after.supplies);
    const need = after.newNeed ? `, needs ${after.newNeed.quantity} ${after.newNeed.item}` : '';
    entries.push({
      id: r.id, at: r.created_at, kind: 'shelter.update',
      title: `${sh.name}: ${after.occupancy ?? '?'} of ${sh.capacity}${problems ? `, ${problems}` : ''}${need}`,
      actorName: name(r), entityType: 'shelter', entityId: r.entity_id,
    });
  }

  entries.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  return { villageId: village.id, villageName: village.name, entries };
}
