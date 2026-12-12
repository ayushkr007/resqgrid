import { randomUUID } from 'node:crypto';
import {
  ConflictError, ForbiddenError, NotFoundError, ValidationError,
  type ShelterDTO, type ShelterUpdateReq,
} from '@resqgrid/contracts';
import type { z } from 'zod';
import type { AppContext } from '../../http/register';
import type { Actor, StaffActor } from '../../http/actor';
import { isUniqueViolation } from '../../db/connection';
import { mapShelter, type ShelterNeedRow, type ShelterRow } from '../../db/mappers';
import { isWithin, staffArea } from '../../services/jurisdiction';
import { writeAudit } from '../../services/audit';

/** Shelter rows with the manager's name. Status is never stored: mapShelter computes it. */
export const SHELTER_SELECT = `
  SELECT s.*, u.name AS manager_name
  FROM shelters s
  LEFT JOIN users u ON u.id = s.manager_user_id`;

export function needsFor(ctx: AppContext, shelterIds: string[]): Map<string, ShelterNeedRow[]> {
  const byShelter = new Map<string, ShelterNeedRow[]>();
  if (shelterIds.length === 0) return byShelter;
  const rows = ctx.db
    .prepare(`SELECT * FROM shelter_needs WHERE status = 'open' AND shelter_id IN (${shelterIds.map(() => '?').join(',')}) ORDER BY created_at DESC`)
    .all(...shelterIds) as ShelterNeedRow[];
  for (const n of rows) byShelter.set(n.shelter_id, [...(byShelter.get(n.shelter_id) ?? []), n]);
  return byShelter;
}

export function shelterDto(ctx: AppContext, id: string): ShelterDTO {
  const row = ctx.db.prepare(`${SHELTER_SELECT} WHERE s.id = ?`).get(id) as ShelterRow | undefined;
  if (!row) throw new NotFoundError('Shelter not found');
  return mapShelter(row, needsFor(ctx, [row.id]).get(row.id) ?? []);
}

export interface ShelterUpdateResult { shelter: ShelterDTO; updateId: string; duplicate: boolean }

/**
 * F3 shelter manager update (route and /sync). Only the shelter's own manager; idempotent by
 * clientId; occupancy can never exceed capacity. Marks the shelter verified now.
 */
export function updateShelter(ctx: AppContext, actor: Actor, body: z.output<typeof ShelterUpdateReq>): ShelterUpdateResult {
  const { db } = ctx;
  const known = db.prepare('SELECT id, shelter_id FROM shelter_updates WHERE client_id = ?').get(body.clientId) as { id: string; shelter_id: string } | undefined;
  if (known) return { shelter: shelterDto(ctx, known.shelter_id), updateId: known.id, duplicate: true };

  const s = db.prepare('SELECT id, capacity, manager_user_id, occupancy FROM shelters WHERE id = ?').get(body.shelterId) as
    { id: string; capacity: number; manager_user_id: string | null; occupancy: number } | undefined;
  if (!s) throw new NotFoundError('Shelter not found');
  if (actor.kind !== 'staff' || actor.role !== 'shelter_manager' || s.manager_user_id !== actor.sub) {
    throw new ForbiddenError('Only this shelter\'s manager can update it');
  }
  if (body.occupancy > s.capacity) throw new ConflictError(`Occupancy is more than capacity (${s.capacity})`);

  const now = Date.now();
  const id = `shu-${randomUUID()}`;
  try {
    db.transaction(() => {
      db.prepare(`INSERT INTO shelter_updates (id, client_id, shelter_id, by_user_id, occupancy, supplies_json, readiness_json, note, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, body.clientId, s.id, actor.sub, body.occupancy, JSON.stringify(body.supplies), JSON.stringify(body.readiness), body.note ?? null, now);
      db.prepare('UPDATE shelters SET occupancy = ?, supplies_json = ?, readiness_json = ?, last_verified_at = ? WHERE id = ?')
        .run(body.occupancy, JSON.stringify(body.supplies), JSON.stringify(body.readiness), now, s.id);
      if (body.newNeed) {
        db.prepare("INSERT INTO shelter_needs (id, shelter_id, item, quantity, status, created_at) VALUES (?, ?, ?, ?, 'open', ?)")
          .run(`need-${randomUUID()}`, s.id, body.newNeed.item, body.newNeed.quantity, now);
      }
      writeAudit(db, actor, 'shelter.update', 'shelter', s.id, { occupancy: s.occupancy },
        { occupancy: body.occupancy, supplies: body.supplies, newNeed: body.newNeed ?? null }, now);
    })();
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    const row = db.prepare('SELECT id, shelter_id FROM shelter_updates WHERE client_id = ?').get(body.clientId) as { id: string; shelter_id: string } | undefined;
    if (!row) throw e;
    return { shelter: shelterDto(ctx, row.shelter_id), updateId: row.id, duplicate: true };
  }
  return { shelter: shelterDto(ctx, s.id), updateId: id, duplicate: false };
}

/** P1: reminder to the manager. Registered with its role and area checks; sends nothing yet. */
/** A second "please update" for the same shelter within this window is refused. */
export const NUDGE_COOLDOWN_MS = 10 * 60 * 1000;

/**
 * "Ask manager to update": recorded on the shelter so the manager's screen (F3) shows the request.
 * No push/SMS is sent; the request is outstanding while lastNudgedAt > lastVerifiedAt.
 */
export function nudgeShelter(ctx: AppContext, actor: StaffActor, id: string, now = Date.now()): { sent: boolean } {
  const { db } = ctx;
  const s = db.prepare('SELECT village_id, last_nudged_at FROM shelters WHERE id = ?').get(id) as
    | { village_id: string; last_nudged_at: number | null }
    | undefined;
  if (!s || !isWithin(db, staffArea(actor), { type: 'village', id: s.village_id })) throw new NotFoundError('Shelter not found');
  if (s.last_nudged_at !== null && now - s.last_nudged_at < NUDGE_COOLDOWN_MS) {
    const min = Math.max(1, Math.round((now - s.last_nudged_at) / 60_000));
    throw new ConflictError(`Already asked ${min} min ago`);
  }
  db.transaction(() => {
    db.prepare('UPDATE shelters SET last_nudged_at = ? WHERE id = ?').run(now, id);
    writeAudit(db, actor, 'shelter.nudge', 'shelter', id, { lastNudgedAt: s.last_nudged_at }, { lastNudgedAt: now }, now);
  })();
  return { sent: true };
}

export function assertShelterPath(paramId: string, bodyId: string): void {
  if (paramId !== bodyId) throw new ValidationError('Shelter id in the path and body differ', { shelterId: 'Must match the shelter in the address' });
}
