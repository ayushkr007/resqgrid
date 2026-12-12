import type { JurisdictionType } from '@resqgrid/contracts';
import type { DB } from '../db/connection';

export interface AreaRef {
  type: JurisdictionType;
  id: string;
}

interface Chain {
  village?: string;
  gp?: string;
  block?: string;
  district?: string;
}

/** Walks up from any area to its district. Returns null if the area does not exist. */
export function ancestry(db: DB, area: AreaRef): Chain | null {
  switch (area.type) {
    case 'village': {
      const r = db.prepare(`
        SELECT v.id AS village, g.id AS gp, b.id AS block, b.district_id AS district
        FROM villages v JOIN gram_panchayats g ON g.id = v.gp_id JOIN blocks b ON b.id = g.block_id
        WHERE v.id = ?`).get(area.id) as Chain | undefined;
      return r ?? null;
    }
    case 'gp': {
      const r = db.prepare(`
        SELECT g.id AS gp, b.id AS block, b.district_id AS district
        FROM gram_panchayats g JOIN blocks b ON b.id = g.block_id WHERE g.id = ?`).get(area.id) as Chain | undefined;
      return r ?? null;
    }
    case 'block': {
      const r = db.prepare('SELECT id AS block, district_id AS district FROM blocks WHERE id = ?').get(area.id) as Chain | undefined;
      return r ?? null;
    }
    case 'district': {
      const r = db.prepare('SELECT id AS district FROM districts WHERE id = ?').get(area.id) as Chain | undefined;
      return r ?? null;
    }
  }
}

/**
 * True when `target` lies inside (or equals) the actor's area.
 * A block officer may read their block, its GPs and villages, but not another block or the district.
 */
export function isWithin(db: DB, actorArea: AreaRef, target: AreaRef): boolean {
  const chain = ancestry(db, target);
  if (!chain) return false;
  return chain[actorArea.type] === actorArea.id;
}

/** All village ids inside an area. */
export function villageIdsIn(db: DB, area: AreaRef): string[] {
  const sql: Record<JurisdictionType, string> = {
    village: 'SELECT id FROM villages WHERE id = ?',
    gp: 'SELECT id FROM villages WHERE gp_id = ?',
    block: 'SELECT v.id FROM villages v JOIN gram_panchayats g ON g.id = v.gp_id WHERE g.block_id = ?',
    district: `SELECT v.id FROM villages v JOIN gram_panchayats g ON g.id = v.gp_id
               JOIN blocks b ON b.id = g.block_id WHERE b.district_id = ?`,
  };
  return (db.prepare(sql[area.type]).all(area.id) as { id: string }[]).map((r) => r.id);
}

/** Display name of an area, e.g. "Puri" or "Brahmagiri". */
export function areaName(db: DB, area: AreaRef): string {
  const table: Record<JurisdictionType, string> = { district: 'districts', block: 'blocks', gp: 'gram_panchayats', village: 'villages' };
  const r = db.prepare(`SELECT name FROM ${table[area.type]} WHERE id = ?`).get(area.id) as { name: string } | undefined;
  return r?.name ?? area.id;
}

/** The area a staff token covers. */
export function staffArea(actor: { jType: JurisdictionType; jId: string }): AreaRef {
  return { type: actor.jType, id: actor.jId };
}

/** Finds which kind of area an id belongs to (ids are unique across the four tables). */
export function resolveArea(db: DB, id: string): AreaRef | null {
  const tables: [JurisdictionType, string][] = [['district', 'districts'], ['block', 'blocks'], ['gp', 'gram_panchayats'], ['village', 'villages']];
  for (const [type, table] of tables) {
    if (db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id)) return { type, id };
  }
  return null;
}

export function villageExists(db: DB, id: string): boolean {
  return db.prepare('SELECT 1 FROM villages WHERE id = ?').get(id) !== undefined;
}
