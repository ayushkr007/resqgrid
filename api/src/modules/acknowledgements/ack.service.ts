import { randomUUID } from 'node:crypto';
import {
  ConflictError, ForbiddenError, NotFoundError, ValidationError,
  type AckCoverageEntry, type AckSource,
} from '@resqgrid/contracts';
import type { AppContext } from '../../http/register';
import type { Actor, StaffActor } from '../../http/actor';
import type { DB } from '../../db/connection';
import { isUniqueViolation } from '../../db/connection';
import { isWithin, resolveArea, staffArea, villageIdsIn, type AreaRef } from '../../services/jurisdiction';
import { writeAudit } from '../../services/audit';
import { targetsOf } from '../alerts/alerts.service';

interface AckRow {
  id: string; client_id: string; alert_id: string; village_id: string; source: AckSource;
  device_id: string | null; citizen_id: string | null; user_id: string | null; created_at: number;
}

const toDto = (r: AckRow, duplicate: boolean) => ({
  id: r.id, alertId: r.alert_id, villageId: r.village_id, source: r.source, createdAt: r.created_at, duplicate,
});

/**
 * "I have received this". Idempotent twice over: the same clientId (an offline retry) and the same
 * phone acknowledging the same alert again both return the existing row with duplicate: true.
 */
export function createAck(
  ctx: AppContext,
  actor: Actor,
  body: { clientId: string; alertId: string; villageId: string; source: AckSource },
) {
  const { db } = ctx;
  const byClient = db.prepare('SELECT * FROM acknowledgements WHERE client_id = ?').get(body.clientId) as AckRow | undefined;
  if (byClient) return toDto(byClient, true);

  // Who may acknowledge, and for whom
  let deviceId: string | null = null;
  let citizenId: string | null = null;
  let userId: string | null = null;
  if (body.source === 'citizen') {
    if (actor.kind !== 'citizen' && actor.kind !== 'guest') throw new ForbiddenError('Citizen acknowledgements come from the citizen app');
    if (actor.kind === 'guest' && actor.villageId !== body.villageId) {
      throw new ForbiddenError('Guest access covers only the village chosen on this phone');
    }
    deviceId = actor.deviceId;
    citizenId = actor.kind === 'citizen' ? actor.sub : null;
  } else {
    if (actor.kind !== 'staff' || actor.role !== 'volunteer') throw new ForbiddenError('Only a volunteer can confirm for a village');
    if (!isWithin(db, staffArea(actor), { type: 'village', id: body.villageId })) {
      throw new ForbiddenError('You can only confirm for your own village');
    }
    userId = actor.sub;
  }

  // The alert must be live for this village
  const now = Date.now();
  const alert = db.prepare('SELECT status, expires_at FROM alerts WHERE id = ?').get(body.alertId) as { status: string; expires_at: number } | undefined;
  if (!alert) throw new ValidationError('Unknown alert', { alertId: 'Unknown alert' });
  if (alert.status !== 'published' || alert.expires_at <= now || !targetsOf(db, body.alertId).includes(body.villageId)) {
    throw new ConflictError('This alert is not active for this village');
  }

  // One acknowledgement per phone per alert; one confirmation per volunteer per village per alert
  const existing = (deviceId
    ? db.prepare('SELECT * FROM acknowledgements WHERE alert_id = ? AND device_id = ?').get(body.alertId, deviceId)
    : db.prepare('SELECT * FROM acknowledgements WHERE alert_id = ? AND village_id = ? AND user_id = ?').get(body.alertId, body.villageId, userId)
  ) as AckRow | undefined;
  if (existing) return toDto(existing, true);

  const id = `ack-${randomUUID()}`;
  try {
    db.transaction(() => {
      db.prepare(`INSERT INTO acknowledgements (id, client_id, alert_id, village_id, source, device_id, citizen_id, user_id, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, body.clientId, body.alertId, body.villageId, body.source, deviceId, citizenId, userId, now);
      writeAudit(db, actor, 'ack.confirm', 'ack', id, undefined, { alertId: body.alertId, villageId: body.villageId, source: body.source }, now);
    })();
  } catch (e) {
    // A concurrent retry won the race: return what it wrote.
    if (!isUniqueViolation(e)) throw e;
    const row = (db.prepare('SELECT * FROM acknowledgements WHERE client_id = ?').get(body.clientId)
      ?? db.prepare('SELECT * FROM acknowledgements WHERE alert_id = ? AND device_id = ?').get(body.alertId, deviceId)) as AckRow | undefined;
    if (!row) throw e;
    return toDto(row, true);
  }
  return toDto(db.prepare('SELECT * FROM acknowledgements WHERE id = ?').get(id) as AckRow, false);
}

/** Resolves a jurisdiction id and checks it lies inside the staff user's own area. */
export function areaForStaff(db: DB, actor: StaffActor, jurisdictionId: string): AreaRef {
  const area = resolveArea(db, jurisdictionId);
  if (!area) throw new NotFoundError('Unknown area');
  if (!isWithin(db, staffArea(actor), area)) throw new ForbiddenError('This area is outside your jurisdiction');
  return area;
}

/** Acknowledgement status of every target village of `alertId` inside `villageIds`. */
export function coverageFor(db: DB, alertId: string, villageIds: string[]): AckCoverageEntry[] {
  const inArea = new Set(villageIds);
  const targets = targetsOf(db, alertId).filter((v) => inArea.has(v));
  const stmt = db.prepare(`
    SELECT v.id, v.name, v.name_or,
           COUNT(DISTINCT CASE WHEN a.source = 'citizen' THEN a.device_id END) AS citizen_count,
           MAX(CASE WHEN a.source = 'volunteer' THEN 1 ELSE 0 END) AS volunteer_confirmed,
           MIN(a.created_at) AS first_at
    FROM villages v LEFT JOIN acknowledgements a ON a.village_id = v.id AND a.alert_id = ?
    WHERE v.id = ? GROUP BY v.id`);
  return targets.map((villageId) => {
    const r = stmt.get(alertId, villageId) as {
      id: string; name: string; name_or: string; citizen_count: number; volunteer_confirmed: number; first_at: number | null;
    };
    const volunteerConfirmed = r.volunteer_confirmed === 1;
    return {
      villageId: r.id,
      villageName: r.name,
      villageNameOr: r.name_or,
      status: volunteerConfirmed ? 'acknowledged' : r.citizen_count > 0 ? 'citizens_only' : 'pending',
      citizenCount: r.citizen_count,
      volunteerConfirmed,
      acknowledgedAt: r.first_at,
    } satisfies AckCoverageEntry;
  }).sort((a, b) => a.villageName.localeCompare(b.villageName));
}

export function ackCoverage(ctx: AppContext, actor: StaffActor, alertId: string, jurisdictionId: string) {
  const area = areaForStaff(ctx.db, actor, jurisdictionId);
  if (!ctx.db.prepare('SELECT 1 FROM alerts WHERE id = ?').get(alertId)) throw new NotFoundError('Alert not found');
  return coverageFor(ctx.db, alertId, villageIdsIn(ctx.db, area));
}
