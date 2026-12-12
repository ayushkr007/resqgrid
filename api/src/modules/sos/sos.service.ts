import { randomUUID } from 'node:crypto';
import {
  ConflictError, ForbiddenError, NotFoundError, ValidationError, canSosTransition,
  type CreateSosReq, type EscalateTo, type MySosDTO, type SosDTO, type SosPriority, type SosSource,
  type SosStatus, type Vulnerability,
} from '@resqgrid/contracts';
import type { AppContext } from '../../http/register';
import type { Actor, StaffActor } from '../../http/actor';
import { isUniqueViolation } from '../../db/connection';
import { SOS_SELECT, mapSos, normalizePhone, type SosRow } from '../../db/mappers';
import { isWithin, staffArea, villageExists } from '../../services/jurisdiction';
import { writeAudit } from '../../services/audit';
import { areaForStaff } from '../acknowledgements/ack.service';
import { villageIdsIn } from '../../services/jurisdiction';

const STATUS_WORD: Record<SosStatus, string> = {
  received: 'received', verified: 'verified', assigned: 'assigned', in_progress: 'in progress',
  resolved: 'resolved', escalated: 'escalated', duplicate: 'marked duplicate',
};

/** Throws a readable CONFLICT when a status change is not allowed by the contracts machine. */
export function assertSosMove(from: SosStatus, to: SosStatus): void {
  if (canSosTransition(from, to)) return;
  const hint = to === 'assigned' && from === 'received' ? ' Verify it first.' : '';
  throw new ConflictError(`This request is ${STATUS_WORD[from]} and cannot be ${STATUS_WORD[to]} now.${hint}`);
}

/** Server-side priority (never trusted from the client). */
export function computePriority(type: CreateSosReq['type'], peopleCount: number, v: Vulnerability): SosPriority {
  const anyVulnerable = v.elderly || v.disability || v.pregnant || v.children;
  if (type === 'trapped') return 'critical';
  if (type === 'medical') return v.elderly || v.disability || v.pregnant ? 'critical' : 'high';
  if (type === 'evacuation' && (anyVulnerable || peopleCount >= 10)) return 'high';
  if (anyVulnerable) return 'high';
  return 'normal';
}

export function loadSosRow(ctx: AppContext, id: string): SosRow | undefined {
  return ctx.db.prepare(`${SOS_SELECT} WHERE s.id = ?`).get(id) as SosRow | undefined;
}

/** An SOS the staff user may act on; NOT_FOUND outside their area so ids do not leak. */
export function sosForStaff(ctx: AppContext, actor: StaffActor, id: string): SosRow {
  const row = loadSosRow(ctx, id);
  if (!row || !isWithin(ctx.db, staffArea(actor), { type: 'village', id: row.village_id })) throw new NotFoundError('Request not found');
  return row;
}

export interface CreateSosResult { sos: SosDTO; duplicate: boolean }

/**
 * Creates an SOS from any channel. Used by POST /sos and by /sync (which passes the phone's
 * createdAt). Idempotent by clientId: a retry returns the request already stored.
 */
export function createSos(ctx: AppContext, actor: Actor, body: CreateSosReq, opts: { createdAt?: number } = {}): CreateSosResult {
  const { db } = ctx;
  const existing = db.prepare('SELECT id FROM sos_requests WHERE client_id = ?').get(body.clientId) as { id: string } | undefined;
  if (existing) return { sos: mapSos(loadSosRow(ctx, existing.id)!), duplicate: true };

  if (!villageExists(db, body.villageId)) throw new ValidationError('Unknown village', { villageId: 'Unknown village' });

  let source: SosSource;
  let citizenId: string | null = null;
  let deviceId: string | null = null;
  let createdByUserId: string | null = null;
  let callbackPhone: string | null = null;

  switch (actor.kind) {
    case 'citizen': {
      source = 'citizen_app';
      citizenId = actor.sub;
      deviceId = actor.deviceId;
      const c = db.prepare('SELECT phone FROM citizens WHERE id = ?').get(actor.sub) as { phone: string } | undefined;
      callbackPhone = c?.phone ?? null; // the citizen's own verified number; a device-supplied number is ignored
      break;
    }
    case 'guest':
      if (actor.villageId !== body.villageId) throw new ForbiddenError('Guest access covers only the village chosen on this phone');
      source = 'citizen_guest';
      deviceId = actor.deviceId;
      break;
    case 'staff':
      if (actor.role === 'volunteer') source = 'volunteer_assisted';
      else if (actor.role === 'deoc_officer' || actor.role === 'block_officer') source = 'phone_logged';
      else throw new ForbiddenError('Your role cannot create help requests');
      if (!isWithin(db, staffArea(actor), { type: 'village', id: body.villageId })) {
        throw new ForbiddenError('That village is outside your area');
      }
      createdByUserId = actor.sub;
      callbackPhone = body.callbackPhone ? normalizePhone(body.callbackPhone) : null;
      break;
    default:
      throw new ForbiddenError('Log in to send a request');
  }

  const now = Date.now();
  const id = `sos-${randomUUID()}`;
  const priority = computePriority(body.type, body.peopleCount, body.vulnerability);
  try {
    db.transaction(() => {
      db.prepare(`
        INSERT INTO sos_requests (id, client_id, source, village_id, citizen_id, device_id, created_by_user_id,
          callback_phone, type, people_count, vulnerability_json, lat, lng, note, priority, status, created_at, received_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', ?, ?)`).run(
        id, body.clientId, source, body.villageId, citizenId, deviceId, createdByUserId, callbackPhone,
        body.type, body.peopleCount, JSON.stringify(body.vulnerability), body.lat ?? null, body.lng ?? null,
        body.note ?? null, priority, opts.createdAt ?? now, now,
      );
      writeAudit(db, actor, 'sos.create', 'sos', id, undefined, { source, type: body.type, priority, villageId: body.villageId }, now);
    })();
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    const row = db.prepare('SELECT id FROM sos_requests WHERE client_id = ?').get(body.clientId) as { id: string } | undefined;
    if (!row) throw e;
    return { sos: mapSos(loadSosRow(ctx, row.id)!), duplicate: true };
  }
  return { sos: mapSos(loadSosRow(ctx, id)!), duplicate: false };
}

export function listSos(ctx: AppContext, actor: StaffActor, jurisdictionId: string, status?: string): SosDTO[] {
  const area = areaForStaff(ctx.db, actor, jurisdictionId);
  const ids = villageIdsIn(ctx.db, area);
  if (ids.length === 0) return [];
  const params: unknown[] = [...ids];
  let where = `s.village_id IN (${ids.map(() => '?').join(',')})`;
  if (status) {
    where += ' AND s.status = ?';
    params.push(status);
  }
  const rows = ctx.db.prepare(`${SOS_SELECT} WHERE ${where} ORDER BY s.received_at DESC, s.id`).all(...params) as SosRow[];
  return rows.map((r) => mapSos(r));
}

export function getSos(ctx: AppContext, actor: StaffActor, id: string): SosDTO {
  return mapSos(sosForStaff(ctx, actor, id));
}

/** C6: requests made from this phone (and, for a logged-in citizen, from any phone). */
export function mySos(ctx: AppContext, actor: Actor): MySosDTO[] {
  const { db } = ctx;
  let rows: SosRow[];
  if (actor.kind === 'citizen') {
    rows = db.prepare(`${SOS_SELECT} WHERE s.citizen_id = ? OR s.device_id = ? ORDER BY s.created_at DESC LIMIT 50`)
      .all(actor.sub, actor.deviceId) as SosRow[];
  } else if (actor.kind === 'guest') {
    rows = db.prepare(`${SOS_SELECT} WHERE s.device_id = ? ORDER BY s.created_at DESC LIMIT 50`).all(actor.deviceId) as SosRow[];
  } else {
    throw new ForbiddenError('Only the citizen app can do this');
  }

  const stamps = db.prepare('SELECT received_at, verified_at, assigned_at, resolved_at FROM sos_requests WHERE id = ?');
  const accepted = db.prepare('SELECT MIN(accepted_at) AS at FROM tasks WHERE sos_id = ? AND accepted_at IS NOT NULL');
  const events = db.prepare(`SELECT action, created_at FROM audit_log
    WHERE entity_type = 'sos' AND entity_id = ? AND action IN ('sos.escalate','sos.duplicate') ORDER BY created_at`);

  return rows.map((r) => {
    const t = stamps.get(r.id) as { received_at: number; verified_at: number | null; assigned_at: number | null; resolved_at: number | null };
    const timeline: { status: SosStatus; at: number }[] = [{ status: 'received', at: t.received_at }];
    if (t.verified_at !== null) timeline.push({ status: 'verified', at: t.verified_at });
    if (t.assigned_at !== null) timeline.push({ status: 'assigned', at: t.assigned_at });
    const acc = (accepted.get(r.id) as { at: number | null }).at;
    if (acc !== null) timeline.push({ status: 'in_progress', at: acc });
    for (const e of events.all(r.id) as { action: string; created_at: number }[]) {
      timeline.push({ status: e.action === 'sos.escalate' ? 'escalated' : 'duplicate', at: e.created_at });
    }
    if (t.resolved_at !== null) timeline.push({ status: 'resolved', at: t.resolved_at });
    // Stable order by time; ties keep the lifecycle order above.
    const ordered = timeline.map((e, i) => ({ ...e, i })).sort((a, b) => a.at - b.at || a.i - b.i).map(({ status, at }) => ({ status, at }));
    return {
      id: r.id, clientId: r.client_id, type: r.type, peopleCount: r.people_count, status: r.status,
      assigneeName: r.assignee_name, timeline: ordered,
    };
  });
}

export function verifySos(ctx: AppContext, actor: StaffActor, id: string): SosDTO {
  const row = sosForStaff(ctx, actor, id);
  assertSosMove(row.status, 'verified');
  const now = Date.now();
  ctx.db.transaction(() => {
    ctx.db.prepare("UPDATE sos_requests SET status = 'verified', verified_at = ? WHERE id = ?").run(now, id);
    writeAudit(ctx.db, actor, 'sos.verify', 'sos', id, { status: row.status }, { status: 'verified' }, now);
  })();
  return mapSos(loadSosRow(ctx, id)!);
}

export function duplicateSos(ctx: AppContext, actor: StaffActor, id: string, duplicateOf: string): SosDTO {
  const row = sosForStaff(ctx, actor, id);
  if (duplicateOf === id) throw new ValidationError('A request cannot duplicate itself', { duplicateOf: 'Pick a different request' });
  const original = loadSosRow(ctx, duplicateOf);
  if (!original || original.status === 'duplicate' || !isWithin(ctx.db, staffArea(actor), { type: 'village', id: original.village_id })) {
    throw new ValidationError('Pick an existing request in your area', { duplicateOf: 'Pick an existing request in your area' });
  }
  assertSosMove(row.status, 'duplicate');
  const now = Date.now();
  ctx.db.transaction(() => {
    ctx.db.prepare("UPDATE sos_requests SET status = 'duplicate', duplicate_of = ? WHERE id = ?").run(duplicateOf, id);
    writeAudit(ctx.db, actor, 'sos.duplicate', 'sos', id, { status: row.status }, { status: 'duplicate', duplicateOf }, now);
  })();
  return mapSos(loadSosRow(ctx, id)!);
}

export function escalateSos(ctx: AppContext, actor: StaffActor, id: string, body: { reason: string; to: EscalateTo }): SosDTO {
  const row = sosForStaff(ctx, actor, id);
  assertSosMove(row.status, 'escalated');
  const now = Date.now();
  // Records the routing only. ResQGrid never dispatches ODRAF/NDRF or any other force.
  ctx.db.transaction(() => {
    ctx.db.prepare("UPDATE sos_requests SET status = 'escalated', escalated_to = ?, escalation_reason = ? WHERE id = ?")
      .run(body.to, body.reason, id);
    writeAudit(ctx.db, actor, 'sos.escalate', 'sos', id, { status: row.status }, { status: 'escalated', to: body.to, reason: body.reason }, now);
  })();
  return mapSos(loadSosRow(ctx, id)!);
}
