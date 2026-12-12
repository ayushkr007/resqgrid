import type { Router } from 'express';
import { NotFoundError } from '@resqgrid/contracts';
import { register, type AppContext } from '../../http/register';
import { mapShelter, type ShelterNeedRow, type ShelterRow } from '../../db/mappers';

/** Shelter rows with the manager's name. Status is never stored: mapShelter computes it. */
const SHELTER_SELECT = `
  SELECT s.*, u.name AS manager_name
  FROM shelters s
  LEFT JOIN users u ON u.id = s.manager_user_id`;

function needsFor(ctx: AppContext, shelterIds: string[]): Map<string, ShelterNeedRow[]> {
  const byShelter = new Map<string, ShelterNeedRow[]>();
  if (shelterIds.length === 0) return byShelter;
  const rows = ctx.db
    .prepare(`SELECT * FROM shelter_needs WHERE status = 'open' AND shelter_id IN (${shelterIds.map(() => '?').join(',')}) ORDER BY created_at DESC`)
    .all(...shelterIds) as ShelterNeedRow[];
  for (const n of rows) byShelter.set(n.shelter_id, [...(byShelter.get(n.shelter_id) ?? []), n]);
  return byShelter;
}

export function registerShelterRoutes(router: Router, ctx: AppContext): void {
  // Public: citizens need shelter locations and status, also before login (guest SOS) and offline cache.
  register(router, ctx, 'listShelters', ({ query }) => {
    const rows = (query.villageId
      ? ctx.db.prepare(`${SHELTER_SELECT} WHERE s.village_id = ? ORDER BY s.name`).all(query.villageId)
      : ctx.db.prepare(`${SHELTER_SELECT} ORDER BY s.name LIMIT 200`).all()) as ShelterRow[];
    const needs = needsFor(ctx, rows.map((r) => r.id));
    const now = Date.now();
    return rows.map((r) => mapShelter(r, needs.get(r.id) ?? [], now));
  });

  register(router, ctx, 'getShelter', ({ params }) => {
    const row = ctx.db.prepare(`${SHELTER_SELECT} WHERE s.id = ?`).get(params.id) as ShelterRow | undefined;
    if (!row) throw new NotFoundError('Shelter not found');
    return mapShelter(row, needsFor(ctx, [row.id]).get(row.id) ?? []);
  });

  // Phase 4: updateShelter (shelter manager, own shelter only) and nudgeShelter.
}
