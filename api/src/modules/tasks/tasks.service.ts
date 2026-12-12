import { randomUUID } from 'node:crypto';
import {
  ConflictError, ForbiddenError, NotFoundError, ValidationError, canSosTransition, canTaskTransition,
  sosEffectOfTask, CONTROL_ROLES,
  type SosPriority, type SosStatus, type SosType, type TaskDTO, type TaskStatus, type TaskTo, type VolunteerDTO,
  type Vulnerability,
} from '@resqgrid/contracts';
import type { AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { isWithin, staffArea, villageIdsIn, type AreaRef } from '../../services/jurisdiction';
import { writeAudit } from '../../services/audit';
import { assertSosMove, sosForStaff } from '../sos/sos.service';

interface TaskRow {
  id: string; sos_id: string | null; village_id: string; village_name: string; assignee_user_id: string;
  assignee_name: string; assigned_by_name: string; title: string; title_or: string; priority: SosPriority;
  status: TaskStatus; location_json: string | null; callback_phone: string | null; outcome_note: string | null;
  photo_url: string | null; created_at: number; accepted_at: number | null; reached_at: number | null; resolved_at: number | null;
}

/** Task with village, assignee, assigner and the SOS call-back number (the assignee may call back). */
const TASK_SELECT = `
  SELECT t.*, v.name AS village_name, a.name AS assignee_name, b.name AS assigned_by_name,
         COALESCE(s.callback_phone, c.phone) AS callback_phone
  FROM tasks t
  JOIN villages v ON v.id = t.village_id
  JOIN users a ON a.id = t.assignee_user_id
  JOIN users b ON b.id = t.assigned_by
  LEFT JOIN sos_requests s ON s.id = t.sos_id
  LEFT JOIN citizens c ON c.id = s.citizen_id`;

function mapTask(r: TaskRow): TaskDTO {
  return {
    id: r.id, sosId: r.sos_id, villageId: r.village_id, villageName: r.village_name,
    assigneeUserId: r.assignee_user_id, assigneeName: r.assignee_name, assignedByName: r.assigned_by_name,
    title: r.title, titleOr: r.title_or, priority: r.priority, status: r.status,
    location: r.location_json ? (JSON.parse(r.location_json) as { lat: number; lng: number }) : null,
    callbackPhone: r.callback_phone, outcomeNote: r.outcome_note, photoUrl: r.photo_url,
    createdAt: r.created_at, acceptedAt: r.accepted_at, reachedAt: r.reached_at, resolvedAt: r.resolved_at,
  };
}

function loadTask(ctx: AppContext, id: string): TaskRow | undefined {
  return ctx.db.prepare(`${TASK_SELECT} WHERE t.id = ?`).get(id) as TaskRow | undefined;
}

// ── task titles (Odia strings are drafts pending native-speaker review) ─────────
const TYPE_EN: Record<SosType, string> = {
  evacuation: 'Evacuation help', medical: 'Medical help', food_water: 'Food and water', trapped: 'Rescue (trapped)', other: 'Help needed',
};
const TYPE_OR: Record<SosType, string> = {
  evacuation: 'ସ୍ଥାନାନ୍ତର ସହାୟତା', medical: 'ଚିକିତ୍ସା ସହାୟତା', food_water: 'ଖାଦ୍ୟ ଓ ପାଣି', trapped: 'ଉଦ୍ଧାର (ଫସିଯାଇଛନ୍ତି)', other: 'ସହାୟତା ଆବଶ୍ୟକ',
};
const VULN: [keyof Vulnerability, string, string][] = [
  ['elderly', 'elderly', 'ବୟସ୍କ'], ['disability', 'disability', 'ଭିନ୍ନକ୍ଷମ'], ['pregnant', 'pregnant', 'ଗର୍ଭବତୀ'], ['children', 'children', 'ଶିଶୁ'],
];

export function taskTitles(type: SosType, people: number, v: Vulnerability): { en: string; or: string } {
  const main = VULN.find(([k]) => v[k]);
  return {
    en: `${TYPE_EN[type]}: ${people} ${people === 1 ? 'person' : 'people'}${main ? `, ${main[1]}` : ''}`,
    or: `${TYPE_OR[type]}: ${people} ଜଣ${main ? `, ${main[2]}` : ''}`,
  };
}

// ── assignment ────────────────────────────────────────────────────────────────
export function assignSos(ctx: AppContext, actor: StaffActor, sosId: string, body: { volunteerUserId: string; priority?: SosPriority }): TaskDTO {
  const { db } = ctx;
  const sos = sosForStaff(ctx, actor, sosId);
  assertSosMove(sos.status, 'assigned');

  const vol = db.prepare("SELECT id, jurisdiction_type, jurisdiction_id FROM users WHERE id = ? AND role = 'volunteer'")
    .get(body.volunteerUserId) as { id: string; jurisdiction_type: AreaRef['type']; jurisdiction_id: string } | undefined;
  if (!vol || !isWithin(db, { type: vol.jurisdiction_type, id: vol.jurisdiction_id }, { type: 'village', id: sos.village_id })) {
    throw new ValidationError('This volunteer does not cover that village', { volunteerUserId: 'This volunteer does not cover that village' });
  }

  const now = Date.now();
  const id = `tsk-${randomUUID()}`;
  const priority = body.priority ?? sos.priority;
  const vuln = JSON.parse(sos.vulnerability_json) as Vulnerability;
  const titles = taskTitles(sos.type, sos.people_count, vuln);
  const village = db.prepare('SELECT lat, lng FROM villages WHERE id = ?').get(sos.village_id) as { lat: number; lng: number };
  const location = { lat: sos.lat ?? village.lat, lng: sos.lng ?? village.lng };

  db.transaction(() => {
    if (sos.status === 'escalated') {
      // Re-assignment: the old open task is handed back.
      db.prepare("UPDATE tasks SET status = 'escalated' WHERE sos_id = ? AND status NOT IN ('resolved','escalated')").run(sosId);
    }
    db.prepare(`INSERT INTO tasks (id, sos_id, village_id, assignee_user_id, assigned_by, title, title_or, priority, status, location_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'assigned', ?, ?)`)
      .run(id, sosId, sos.village_id, vol.id, actor.sub, titles.en, titles.or, priority, JSON.stringify(location), now);
    db.prepare("UPDATE sos_requests SET status = 'assigned', assigned_at = ?, priority = ? WHERE id = ?").run(now, priority, sosId);
    writeAudit(db, actor, 'sos.assign', 'sos', sosId, { status: sos.status }, { status: 'assigned', taskId: id, volunteerUserId: vol.id }, now);
  })();
  return mapTask(loadTask(ctx, id)!);
}

// ── volunteers ────────────────────────────────────────────────────────────────
function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export function listVolunteers(ctx: AppContext, actor: StaffActor, villageId?: string): VolunteerDTO[] {
  const { db } = ctx;
  const mine = staffArea(actor);
  const target = villageId ? (db.prepare('SELECT lat, lng FROM villages WHERE id = ?').get(villageId) as { lat: number; lng: number } | undefined) : undefined;
  if (villageId && !target) throw new ValidationError('Unknown village', { villageId: 'Unknown village' });

  const vols = db.prepare(`SELECT u.id, u.name, u.jurisdiction_type, u.jurisdiction_id,
      (SELECT COUNT(*) FROM tasks t WHERE t.assignee_user_id = u.id AND t.status NOT IN ('resolved','escalated')) AS open_tasks
    FROM users u WHERE u.role = 'volunteer' ORDER BY u.name`).all() as {
      id: string; name: string; jurisdiction_type: AreaRef['type']; jurisdiction_id: string; open_tasks: number;
    }[];

  const villageStmt = db.prepare('SELECT id, name, lat, lng FROM villages WHERE id = ?');
  const out: VolunteerDTO[] = [];
  for (const v of vols) {
    const area: AreaRef = { type: v.jurisdiction_type, id: v.jurisdiction_id };
    if (!isWithin(db, mine, area)) continue;
    // A volunteer normally covers one village; for a wider area use its first village.
    const homeId = area.type === 'village' ? area.id : villageIdsIn(db, area)[0];
    if (!homeId) continue;
    const home = villageStmt.get(homeId) as { id: string; name: string; lat: number; lng: number };
    out.push({
      id: v.id, name: v.name, villageId: home.id, villageName: home.name, openTasks: v.open_tasks,
      distanceM: target ? haversineM(home, target) : null,
    });
  }
  return out.sort((a, b) => (a.distanceM ?? 0) - (b.distanceM ?? 0) || a.openTasks - b.openTasks || a.name.localeCompare(b.name));
}

// ── tasks ─────────────────────────────────────────────────────────────────────
const PRIORITY_RANK: Record<SosPriority, number> = { critical: 0, high: 1, normal: 2, low: 3 };

export function myTasks(ctx: AppContext, actor: StaffActor): TaskDTO[] {
  const open = ctx.db.prepare(`${TASK_SELECT} WHERE t.assignee_user_id = ? AND t.status NOT IN ('resolved','escalated')`).all(actor.sub) as TaskRow[];
  const done = ctx.db.prepare(`${TASK_SELECT} WHERE t.assignee_user_id = ? AND t.status IN ('resolved','escalated')
    ORDER BY COALESCE(t.resolved_at, t.created_at) DESC LIMIT 20`).all(actor.sub) as TaskRow[];
  open.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.created_at - b.created_at);
  return [...open, ...done].map(mapTask);
}

function taskForStaff(ctx: AppContext, actor: StaffActor, id: string): TaskRow {
  const row = loadTask(ctx, id);
  if (!row) throw new NotFoundError('Task not found');
  if (actor.role === 'volunteer') {
    if (row.assignee_user_id !== actor.sub) throw new NotFoundError('Task not found');
    return row;
  }
  if (!(CONTROL_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError('Your role cannot view tasks');
  if (!isWithin(ctx.db, staffArea(actor), { type: 'village', id: row.village_id })) throw new NotFoundError('Task not found');
  return row;
}

export function getTask(ctx: AppContext, actor: StaffActor, id: string): TaskDTO {
  return mapTask(taskForStaff(ctx, actor, id));
}

const TASK_WORD: Record<TaskStatus, string> = {
  assigned: 'assigned', accepted: 'accepted', on_the_way: 'on the way', reached: 'reached',
  resolved: 'resolved', needs_help: 'waiting for more help', escalated: 'escalated',
};

/** Loads a task for its assignee only (used by the route and by /sync). */
export function taskForAssignee(ctx: AppContext, actor: StaffActor, id: string): TaskRow {
  const row = loadTask(ctx, id);
  if (!row || row.assignee_user_id !== actor.sub) {
    if (row && actor.role === 'volunteer') throw new NotFoundError('Task not found');
    throw new ForbiddenError('Only the assigned volunteer can update this task');
  }
  return row;
}

export function transitionTask(
  ctx: AppContext,
  actor: StaffActor,
  id: string,
  body: { to: TaskTo; note?: string; photoUrl?: string },
): TaskDTO {
  const { db } = ctx;
  if (actor.role !== 'volunteer') throw new ForbiddenError('Only the assigned volunteer can update this task');
  const task = taskForAssignee(ctx, actor, id);
  if (!canTaskTransition(task.status, body.to)) {
    throw new ConflictError(`This task is ${TASK_WORD[task.status]} and cannot move to ${TASK_WORD[body.to]}.`);
  }
  if (body.to === 'resolved' && !body.note?.trim()) {
    throw new ValidationError('An outcome note is required to resolve a task', { note: 'Write what was done' });
  }

  const now = Date.now();
  const stampCol: Partial<Record<TaskTo, string>> = { accepted: 'accepted_at', reached: 'reached_at', resolved: 'resolved_at' };
  const col = stampCol[body.to];

  db.transaction(() => {
    db.prepare(`UPDATE tasks SET status = ?, outcome_note = COALESCE(?, outcome_note), photo_url = COALESCE(?, photo_url)
                ${col ? `, ${col} = ?` : ''} WHERE id = ?`)
      .run(body.to, body.note ?? null, body.photoUrl ?? null, ...(col ? [now] : []), id);

    const effect = sosEffectOfTask[body.to];
    if (task.sos_id && effect) {
      const sos = db.prepare('SELECT status FROM sos_requests WHERE id = ?').get(task.sos_id) as { status: SosStatus };
      if (canSosTransition(sos.status, effect)) {
        db.prepare(`UPDATE sos_requests SET status = ?${effect === 'resolved' ? ', resolved_at = ?' : ''} WHERE id = ?`)
          .run(effect, ...(effect === 'resolved' ? [now] : []), task.sos_id);
        const action = effect === 'in_progress' ? 'sos.in_progress' : effect === 'resolved' ? 'sos.resolve' : 'sos.escalate';
        writeAudit(db, actor, action, 'sos', task.sos_id,
          { status: sos.status }, { status: effect, taskId: id }, now);
      }
    }
    writeAudit(db, actor, `task.${body.to}`, 'task', id, { status: task.status }, { status: body.to, note: body.note ?? null }, now);
  })();
  return mapTask(loadTask(ctx, id)!);
}
