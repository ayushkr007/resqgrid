import type { Router } from 'express';
import { register, type AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { mapVillage, VILLAGE_SELECT, type VillageRow } from '../../db/mappers';
import { staffArea, villageIdsIn } from '../../services/jurisdiction';

export function registerGeoRoutes(router: Router, ctx: AppContext): void {
  register(router, ctx, 'listVillages', ({ query }) => {
    const q = query.q?.trim();
    const rows = q
      ? (ctx.db.prepare(`${VILLAGE_SELECT} WHERE v.name LIKE ? COLLATE NOCASE OR v.name_or LIKE ? ORDER BY v.name LIMIT 50`)
          .all(`%${q}%`, `%${q}%`) as VillageRow[])
      : (ctx.db.prepare(`${VILLAGE_SELECT} ORDER BY v.name LIMIT 200`).all() as VillageRow[]);
    return rows.map(mapVillage);
  });

  // District → block → GP → village, limited to the staff user's own area.
  register(router, ctx, 'geoTree', ({ actor }) => {
    const ids = villageIdsIn(ctx.db, staffArea(actor as StaffActor));
    if (ids.length === 0) return [];
    const rows = ctx.db.prepare(`${VILLAGE_SELECT} WHERE v.id IN (${ids.map(() => '?').join(',')}) ORDER BY d.name, b.name, g.name, v.name`)
      .all(...ids) as VillageRow[];

    type Node<C> = { id: string; name: string; nameOr: string } & C;
    const districts = new Map<string, Node<{ blocks: Map<string, Node<{ gps: Map<string, Node<{ villages: Node<{ lat: number; lng: number }>[] }>> }>> }>>();
    for (const r of rows) {
      let d = districts.get(r.district_id);
      if (!d) districts.set(r.district_id, (d = { id: r.district_id, name: r.district_name, nameOr: r.district_name_or, blocks: new Map() }));
      let b = d.blocks.get(r.block_id);
      if (!b) d.blocks.set(r.block_id, (b = { id: r.block_id, name: r.block_name, nameOr: r.block_name_or, gps: new Map() }));
      let g = b.gps.get(r.gp_id);
      if (!g) b.gps.set(r.gp_id, (g = { id: r.gp_id, name: r.gp_name, nameOr: r.gp_name_or, villages: [] }));
      g.villages.push({ id: r.id, name: r.name, nameOr: r.name_or, lat: r.lat, lng: r.lng });
    }
    return [...districts.values()].map((d) => ({
      id: d.id, name: d.name, nameOr: d.nameOr,
      blocks: [...d.blocks.values()].map((b) => ({
        id: b.id, name: b.name, nameOr: b.nameOr,
        gps: [...b.gps.values()].map((g) => ({ id: g.id, name: g.name, nameOr: g.nameOr, villages: g.villages })),
      })),
    }));
  });
}
