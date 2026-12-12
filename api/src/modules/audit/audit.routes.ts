import type { Router } from 'express';
import { NotFoundError, AuditEntry } from '@resqgrid/contracts';
import type { z } from 'zod';
import { register, type AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { maskPhone } from '../../db/mappers';
import { isWithin, staffArea } from '../../services/jurisdiction';
import { auditActorName } from '../../services/audit';
import { targetsOf } from '../alerts/alerts.service';

/** Villages an audited entity belongs to, used for the area check. Unknown types have none. */
function villagesOf(ctx: AppContext, entityType: string, entityId: string): string[] {
  const one = (sql: string) => {
    const r = ctx.db.prepare(sql).get(entityId) as { village_id: string } | undefined;
    return r ? [r.village_id] : [];
  };
  switch (entityType) {
    case 'sos': return one('SELECT village_id FROM sos_requests WHERE id = ?');
    case 'task': return one('SELECT village_id FROM tasks WHERE id = ?');
    case 'shelter': return one('SELECT village_id FROM shelters WHERE id = ?');
    case 'ack': return one('SELECT village_id FROM acknowledgements WHERE id = ?');
    case 'alert': return targetsOf(ctx.db, entityId);
    default: return [];
  }
}

const parse = (text: string | null): unknown => (text === null ? null : JSON.parse(text));

export function registerAuditRoutes(router: Router, ctx: AppContext): void {
  register(router, ctx, 'audit', ({ actor, query }) => {
    const area = staffArea(actor as StaffActor);
    const villages = villagesOf(ctx, query.entityType, query.entityId);
    if (!villages.some((v) => isWithin(ctx.db, area, { type: 'village', id: v }))) throw new NotFoundError('Nothing found for this item');
    const rows = ctx.db.prepare(`
      SELECT l.*, u.name AS user_name, c.phone AS citizen_phone
      FROM audit_log l
      LEFT JOIN users u ON u.id = l.actor_user_id
      LEFT JOIN citizens c ON c.id = l.actor_citizen_id
      WHERE l.entity_type = ? AND l.entity_id = ?
      ORDER BY l.created_at DESC, l.id`).all(query.entityType, query.entityId) as {
        id: string; actor_kind: z.output<typeof AuditEntry>['actorKind']; action: string; entity_type: string; entity_id: string;
        before_json: string | null; after_json: string | null; created_at: number; user_name: string | null; citizen_phone: string | null;
      }[];
    return rows.map((r): z.input<typeof AuditEntry> => ({
      id: r.id, actorKind: r.actor_kind, actorName: auditActorName(r, maskPhone), action: r.action,
      entityType: r.entity_type, entityId: r.entity_id, before: parse(r.before_json), after: parse(r.after_json), createdAt: r.created_at,
    }));
  });
}
