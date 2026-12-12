import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import {
  ConflictError, ForbiddenError, NotFoundError, ValidationError,
  type CreateAlertReq, type GuidanceInput, type AlertStatus,
} from '@resqgrid/contracts';
import type { AppContext } from '../../http/register';
import type { Actor, StaffActor } from '../../http/actor';
import { ALERT_SELECT, GUIDANCE_SELECT, mapAlert, mapGuidance, type AlertRow, type GuidanceRow } from '../../db/mappers';
import type { DB } from '../../db/connection';
import { isWithin, staffArea, villageExists, villageIdsIn } from '../../services/jurisdiction';
import { writeAudit } from '../../services/audit';
import { mapAiError, type DraftRow } from '../../services/ai';
import { istDateTime } from '../../services/time';

type AlertBody = z.output<typeof CreateAlertReq>;
type GuidanceBody = z.output<typeof GuidanceInput>;

// ── reading ───────────────────────────────────────────────────────────────────
export function targetsOf(db: DB, alertId: string): string[] {
  return (db.prepare('SELECT village_id FROM alert_targets WHERE alert_id = ? ORDER BY village_id').all(alertId) as { village_id: string }[])
    .map((r) => r.village_id);
}

export function loadAlertRow(db: DB, id: string): AlertRow | undefined {
  return db.prepare(`${ALERT_SELECT} WHERE a.id = ?`).get(id) as AlertRow | undefined;
}

export function alertDto(db: DB, row: AlertRow) {
  const guidance = db.prepare(`${GUIDANCE_SELECT} WHERE g.alert_id = ? ORDER BY g.phase, g.profile_key, g.lang, g.id`).all(row.id) as GuidanceRow[];
  return mapAlert(row, targetsOf(db, row.id), guidance);
}

/** True when at least one of the alert's target villages is inside the staff user's area. */
function touchesArea(db: DB, actor: StaffActor, alertId: string): boolean {
  const area = new Set(villageIdsIn(db, staffArea(actor)));
  return targetsOf(db, alertId).some((v) => area.has(v));
}

/** Loads an alert the user may see; outside their area it does not exist for them. */
function alertInArea(db: DB, actor: StaffActor, id: string): AlertRow {
  const row = loadAlertRow(db, id);
  if (!row || !touchesArea(db, actor, id)) throw new NotFoundError('Alert not found');
  return row;
}

export function listAlerts(ctx: AppContext, actor: StaffActor) {
  const ids = villageIdsIn(ctx.db, staffArea(actor));
  if (ids.length === 0) return [];
  const rows = ctx.db.prepare(`${ALERT_SELECT}
    WHERE a.id IN (SELECT alert_id FROM alert_targets WHERE village_id IN (${ids.map(() => '?').join(',')}))
    ORDER BY a.created_at DESC, a.id`).all(...ids) as AlertRow[];
  return rows.map((r) => alertDto(ctx.db, r));
}

export function getAlert(ctx: AppContext, actor: StaffActor, id: string) {
  return alertDto(ctx.db, alertInArea(ctx.db, actor, id));
}

/** The alert a phone should show for a village: newest published, unexpired alert targeting it. */
export function activeAlertFor(db: DB, villageId: string, now = Date.now()): AlertRow | undefined {
  return db.prepare(`${ALERT_SELECT}
    JOIN alert_targets t ON t.alert_id = a.id
    WHERE t.village_id = ? AND a.status = 'published' AND a.expires_at > ?
    ORDER BY a.published_at DESC, a.id LIMIT 1`).get(villageId, now) as AlertRow | undefined;
}

export function getActiveAlert(ctx: AppContext, actor: Actor, villageId: string) {
  if (actor.kind === 'guest' && actor.villageId !== villageId) {
    throw new ForbiddenError('Guest access covers only the village chosen on this phone');
  }
  if (!villageExists(ctx.db, villageId)) throw new ValidationError('Unknown village', { villageId: 'Unknown village' });
  const row = activeAlertFor(ctx.db, villageId);
  return row ? alertDto(ctx.db, row) : null;
}

// ── writing ───────────────────────────────────────────────────────────────────
function checkTargets(db: DB, actor: StaffActor, villageIds: string[]): string[] {
  const unique = [...new Set(villageIds)];
  const missing = unique.filter((v) => !villageExists(db, v));
  if (missing.length) {
    throw new ValidationError('Unknown village in targets', { targetVillageIds: `Unknown: ${missing.join(', ')}` });
  }
  const area = staffArea(actor);
  if (!unique.every((v) => isWithin(db, area, { type: 'village', id: v }))) {
    throw new ForbiddenError('You can only target villages in your own area');
  }
  return unique;
}

function insertGuidance(db: DB, alertId: string, items: GuidanceBody[], reviewerId: string, now: number): void {
  const ins = db.prepare(`
    INSERT INTO guidance_items (id, alert_id, phase, profile_key, lang, title, body, audio_url, ai_drafted, reviewed_by, reviewed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`);
  // Typed by a person in the composer, so it counts as reviewed by them.
  for (const g of items) ins.run(`gdn-${randomUUID()}`, alertId, g.phase, g.profileKey, g.lang, g.title, g.body, g.audioUrl ?? null, reviewerId, now);
}

function setTargets(db: DB, alertId: string, villageIds: string[]): void {
  db.prepare('DELETE FROM alert_targets WHERE alert_id = ?').run(alertId);
  const ins = db.prepare('INSERT INTO alert_targets (alert_id, village_id) VALUES (?, ?)');
  for (const v of villageIds) ins.run(alertId, v);
}

export function createAlert(ctx: AppContext, actor: StaffActor, body: AlertBody) {
  const { db } = ctx;
  const targets = checkTargets(db, actor, body.targetVillageIds);
  const id = `alt-${randomUUID()}`;
  const now = Date.now();
  db.transaction(() => {
    db.prepare(`
      INSERT INTO alerts (id, source, severity, title, title_or, original_text, issued_at, expires_at,
                          status, demo_simulated, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', 1, ?, ?)`).run(
      id, body.source, body.severity, body.title, body.titleOr, body.originalText, body.issuedAt, body.expiresAt, actor.sub, now);
    setTargets(db, id, targets);
    insertGuidance(db, id, body.guidance ?? [], actor.sub, now);
    writeAudit(db, actor, 'alert.create', 'alert', id, undefined, { status: 'draft', targets }, now);
  })();
  return alertDto(db, loadAlertRow(db, id)!);
}

export function updateAlert(ctx: AppContext, actor: StaffActor, id: string, body: AlertBody) {
  const { db } = ctx;
  const row = alertInArea(db, actor, id);
  if (row.status !== 'draft') throw new ConflictError('Only drafts can be edited');
  const targets = checkTargets(db, actor, body.targetVillageIds);
  const now = Date.now();
  db.transaction(() => {
    db.prepare(`UPDATE alerts SET source = ?, severity = ?, title = ?, title_or = ?, original_text = ?, issued_at = ?, expires_at = ?
                WHERE id = ?`).run(body.source, body.severity, body.title, body.titleOr, body.originalText, body.issuedAt, body.expiresAt, id);
    setTargets(db, id, targets);
    if (body.guidance) {
      db.prepare('DELETE FROM guidance_items WHERE alert_id = ?').run(id);
      insertGuidance(db, id, body.guidance, actor.sub, now);
    }
    writeAudit(db, actor, 'alert.update', 'alert', id, { title: row.title }, { title: body.title, targets }, now);
  })();
  return alertDto(db, loadAlertRow(db, id)!);
}

function changeStatus(db: DB, actor: StaffActor, row: AlertRow, to: AlertStatus, action: string, extra: Record<string, unknown> = {}) {
  writeAudit(db, actor, action, 'alert', row.id, { status: row.status }, { status: to, ...extra });
}

export function approveAlert(ctx: AppContext, actor: StaffActor, id: string) {
  const { db } = ctx;
  const row = alertInArea(db, actor, id);
  if (row.status !== 'draft') throw new ConflictError('Only drafts can be approved');
  const unreviewed = (db.prepare('SELECT COUNT(*) AS n FROM guidance_items WHERE alert_id = ? AND ai_drafted = 1 AND reviewed_at IS NULL')
    .get(id) as { n: number }).n;
  if (unreviewed > 0) throw new ConflictError('Review all AI-drafted guidance first');
  const now = Date.now();
  db.transaction(() => {
    db.prepare("UPDATE alerts SET status = 'approved', approved_by = ?, approved_at = ? WHERE id = ?").run(actor.sub, now, id);
    changeStatus(db, actor, row, 'approved', 'alert.approve');
  })();
  return alertDto(db, loadAlertRow(db, id)!);
}

export function publishAlert(ctx: AppContext, actor: StaffActor, id: string) {
  const { db } = ctx;
  const row = alertInArea(db, actor, id);
  if (row.status === 'draft') throw new ConflictError('The Collector must approve this alert first');
  if (row.status !== 'approved') throw new ConflictError('Only approved alerts can be published');
  const now = Date.now();
  if (row.expires_at <= now) throw new ConflictError('This alert has already expired');
  const targets = targetsOf(db, id);
  db.transaction(() => {
    // An older published alert for any of the same villages is replaced by this one.
    const older = db.prepare(`
      SELECT DISTINCT a.id, a.status FROM alerts a JOIN alert_targets t ON t.alert_id = a.id
      WHERE a.status = 'published' AND a.id != ? AND t.village_id IN (${targets.map(() => '?').join(',')})`)
      .all(id, ...targets) as { id: string; status: AlertStatus }[];
    for (const o of older) {
      db.prepare("UPDATE alerts SET status = 'superseded' WHERE id = ?").run(o.id);
      writeAudit(db, actor, 'alert.supersede', 'alert', o.id, { status: 'published' }, { status: 'superseded', by: id }, now);
    }
    db.prepare("UPDATE alerts SET status = 'published', published_at = ? WHERE id = ?").run(now, id);
    changeStatus(db, actor, row, 'published', 'alert.publish', { superseded: older.map((o) => o.id) });
  })();
  return alertDto(db, loadAlertRow(db, id)!);
}

export function cancelAlert(ctx: AppContext, actor: StaffActor, id: string, reason: string) {
  const { db } = ctx;
  const row = alertInArea(db, actor, id);
  if (!['draft', 'approved', 'published'].includes(row.status)) throw new ConflictError(`A ${row.status} alert cannot be cancelled`);
  db.transaction(() => {
    db.prepare("UPDATE alerts SET status = 'cancelled', cancel_reason = ? WHERE id = ?").run(reason, id);
    changeStatus(db, actor, row, 'cancelled', 'alert.cancel', { reason });
  })();
  return alertDto(db, loadAlertRow(db, id)!);
}

export function reviewGuidance(ctx: AppContext, actor: StaffActor, guidanceId: string, body: GuidanceBody) {
  const { db } = ctx;
  const g = db.prepare(`${GUIDANCE_SELECT} WHERE g.id = ?`).get(guidanceId) as GuidanceRow | undefined;
  if (!g) throw new NotFoundError('Guidance not found');
  const alert = alertInArea(db, actor, g.alert_id);
  if (alert.status !== 'draft' && alert.status !== 'approved') {
    throw new ConflictError('Guidance of a published alert cannot be changed');
  }
  const now = Date.now();
  db.transaction(() => {
    db.prepare(`UPDATE guidance_items SET phase = ?, profile_key = ?, lang = ?, title = ?, body = ?, audio_url = ?,
                reviewed_by = ?, reviewed_at = ? WHERE id = ?`).run(
      body.phase, body.profileKey, body.lang, body.title, body.body,
      body.audioUrl === undefined ? g.audio_url : body.audioUrl, actor.sub, now, guidanceId);
    writeAudit(db, actor, 'guidance.review', 'guidance', guidanceId, { title: g.title }, { title: body.title }, now);
  })();
  return mapGuidance(db.prepare(`${GUIDANCE_SELECT} WHERE g.id = ?`).get(guidanceId) as GuidanceRow);
}

/**
 * P1: "Draft with AI". Turns the official warning into short EN + OR guidance cards.
 * Every drafted row is stored unreviewed (ai_drafted = 1); approveAlert refuses until a person
 * has reviewed each one. Pre-written guidance is never touched.
 */
export async function draftGuidance(ctx: AppContext, actor: StaffActor, id: string) {
  const { db } = ctx;
  const alert = alertInArea(db, actor, id);
  if (alert.status !== 'draft') throw new ConflictError('Only drafts can be drafted with AI');
  if (ctx.cfg.AI_PROVIDER === 'none' || !ctx.drafter) {
    throw new ConflictError('AI drafting is not enabled — pre-written guidance is used');
  }
  const targets = targetsOf(db, id);
  const villages = targets.length
    ? (db.prepare(`SELECT name FROM villages WHERE id IN (${targets.map(() => '?').join(',')}) ORDER BY name`)
        .all(...targets) as { name: string }[]).map((v) => v.name)
    : [];

  let items: DraftRow[];
  try {
    items = await ctx.drafter.draft({
      title: alert.title,
      titleOr: alert.title_or,
      severity: alert.severity,
      originalText: alert.original_text,
      issuedAt: `${istDateTime(alert.issued_at)} IST`,
      expiresAt: `${istDateTime(alert.expires_at)} IST`,
      villages,
    });
  } catch (e) {
    // Never log the prompt or key; the error class is enough to diagnose.
    ctx.log.warn({ alertId: id, err: (e as Error)?.name }, 'AI guidance draft failed');
    throw mapAiError(e);
  }

  // The alert may have changed while the AI call was running.
  const fresh = loadAlertRow(db, id);
  if (!fresh || fresh.status !== 'draft') throw new ConflictError('Only drafts can be drafted with AI');

  const now = Date.now();
  const ids: string[] = [];
  db.transaction(() => {
    // Replace earlier AI drafts nobody has reviewed yet; keep human-written and reviewed rows.
    db.prepare('DELETE FROM guidance_items WHERE alert_id = ? AND ai_drafted = 1 AND reviewed_at IS NULL').run(id);
    const insert = db.prepare(`
      INSERT INTO guidance_items (id, alert_id, phase, profile_key, lang, title, body, audio_url, ai_drafted, reviewed_by, reviewed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 1, NULL, NULL)`);
    for (const it of items) {
      for (const [lang, title, body] of [['en', it.titleEn, it.bodyEn], ['or', it.titleOr, it.bodyOr]] as const) {
        const gid = randomUUID();
        insert.run(gid, id, it.phase, it.profileKey, lang, title, body);
        ids.push(gid);
      }
    }
    writeAudit(db, actor, 'guidance.ai_draft', 'alert', id, null, { items: items.length, rows: ids.length }, now);
  })();

  const rows = db.prepare(`${GUIDANCE_SELECT} WHERE g.id IN (${ids.map(() => '?').join(',')})
    ORDER BY g.phase, g.profile_key, g.lang, g.id`).all(...ids) as GuidanceRow[];
  return rows.map(mapGuidance);
}
