import type { Router } from 'express';
import { register, type AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { mapShelter, type ShelterRow } from '../../db/mappers';
import { SHELTER_SELECT, assertShelterPath, needsFor, nudgeShelter, shelterDto, updateShelter } from './shelters.service';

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

  register(router, ctx, 'getShelter', ({ params }) => shelterDto(ctx, params.id));

  register(router, ctx, 'updateShelter', ({ actor, params, body }) => {
    assertShelterPath(params.id, body.shelterId);
    return updateShelter(ctx, actor, body).shelter;
  });

  register(router, ctx, 'nudgeShelter', ({ actor, params }) => nudgeShelter(ctx, actor as StaffActor, params.id));
}
