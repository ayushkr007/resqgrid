import { randomUUID } from 'node:crypto';
import type { DB } from '../db/connection';
import type { Actor } from '../http/actor';

/**
 * Appends one row to the audit log. Call it inside the same transaction as the change it records.
 * The audit log is never updated or deleted.
 */
export function writeAudit(
  db: DB,
  actor: Actor,
  action: string,
  entityType: string,
  entityId: string,
  before?: unknown,
  after?: unknown,
  now = Date.now(),
): string {
  const id = randomUUID();
  const kind = actor.kind === 'anonymous' ? 'system' : actor.kind;
  db.prepare(`
    INSERT INTO audit_log (id, actor_kind, actor_user_id, actor_citizen_id, actor_device_id,
                           action, entity_type, entity_id, before_json, after_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    id,
    kind,
    actor.kind === 'staff' ? actor.sub : null,
    actor.kind === 'citizen' ? actor.sub : null,
    actor.kind === 'citizen' || actor.kind === 'guest' ? actor.deviceId : null,
    action,
    entityType,
    entityId,
    before === undefined ? null : JSON.stringify(before),
    after === undefined ? null : JSON.stringify(after),
    now,
  );
  return id;
}

/** How an audit row's actor is shown to staff. Citizens are always masked. */
export function auditActorName(r: { actor_kind: string; user_name: string | null; citizen_phone: string | null }, mask: (p: string) => string): string {
  if (r.actor_kind === 'staff') return r.user_name ?? 'Staff';
  if (r.actor_kind === 'citizen') return `Citizen ${r.citizen_phone ? mask(r.citizen_phone) : ''}`.trim();
  if (r.actor_kind === 'guest') return 'Guest (no verified number)';
  return 'System';
}
