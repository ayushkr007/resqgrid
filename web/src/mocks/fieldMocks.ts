/**
 * MOCK ONLY (WEB FORK A): in-memory behaviour for the offline sync, My requests and the field app,
 * so mock mode feels real. Every response keeps the exact contract shape. Live mode never runs this.
 */
import { canTaskTransition, type MySosDTO, type RouteKey, type SyncItem, type TaskDTO } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';
import { applyShelterUpdate } from './shelterMocks';

type Override = (req: Request) => Promise<unknown> | unknown;

const mySos = new Map<string, MySosDTO>();
const tasks = new Map<string, TaskDTO>(fixtures.myTasks.map((t) => [t.id, { ...t, createdAt: Date.now() - 5 * 60_000 }]));
let seq = 1;

const taskId = (req: Request) => decodeURIComponent(new URL(req.url).pathname.split('/').filter(Boolean).at(-1) === 'transition'
  ? new URL(req.url).pathname.split('/').filter(Boolean).at(-2)!
  : new URL(req.url).pathname.split('/').filter(Boolean).at(-1)!);

function applyTask(id: string, to: TaskDTO['status'], note?: string): TaskDTO | string {
  const t = tasks.get(id);
  if (!t) return 'Task not found';
  if (!canTaskTransition(t.status, to)) return `Cannot go from ${t.status} to ${to}`;
  const now = Date.now();
  const next: TaskDTO = {
    ...t, status: to,
    acceptedAt: to === 'accepted' ? now : t.acceptedAt,
    reachedAt: to === 'reached' ? now : t.reachedAt,
    resolvedAt: to === 'resolved' ? now : t.resolvedAt,
    outcomeNote: note ?? t.outcomeNote,
  };
  tasks.set(id, next);
  return next;
}

export const fieldOverrides: Partial<Record<RouteKey, Override>> = {
  sync: async (req) => {
    const body = (await req.json()) as { items: SyncItem[] };
    const results = body.items.map((item) => {
      if (item.kind === 'sos.create') {
        const p = item.payload;
        const known = mySos.get(p.clientId);
        if (known) return { clientId: item.clientId, status: 'duplicate', serverId: known.id };
        const id = `sos-mock-${seq++}`;
        mySos.set(p.clientId, { id, clientId: p.clientId, type: p.type, peopleCount: p.peopleCount, status: 'received', assigneeName: null, timeline: [{ status: 'received', at: Date.now() }] });
        return { clientId: item.clientId, status: 'accepted', serverId: id };
      }
      if (item.kind === 'task.update') {
        const r = applyTask(item.payload.taskId, item.payload.to, item.payload.note);
        return typeof r === 'string'
          ? { clientId: item.clientId, status: 'rejected', error: { code: 'CONFLICT', message: r } }
          : { clientId: item.clientId, status: 'accepted', serverId: r.id };
      }
      if (item.kind === 'shelter.update') {
        const r = applyShelterUpdate(item.payload);
        if (!r.ok) return { clientId: item.clientId, status: 'rejected', error: { code: 'CONFLICT', message: r.message } };
        return { clientId: item.clientId, status: r.duplicate ? 'duplicate' : 'accepted', serverId: item.payload.shelterId };
      }
      return { clientId: item.clientId, status: 'accepted', serverId: `mock-${seq++}` };
    });
    return { results, serverTime: Date.now() };
  },
  mySos: () => [...mySos.values()],
  myTasks: () => [...tasks.values()],
  getTask: (req) => tasks.get(taskId(req)) ?? fixtures.getTask,
  transitionTask: async (req) => {
    const b = (await req.json()) as { to: TaskDTO['status']; note?: string };
    const r = applyTask(taskId(req), b.to, b.note);
    return typeof r === 'string' ? fixtures.transitionTask : r;
  },
  assistedSignup: async (req) => {
    const b = (await req.json()) as { phone: string; name: string; villageId: string };
    return { ...fixtures.assistedSignup, name: b.name, villageId: b.villageId, phoneMasked: `+91 ${b.phone.slice(0, 2)}•••••${b.phone.slice(-3)}`, createdAt: Date.now() };
  },
};
