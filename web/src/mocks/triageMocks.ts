/**
 * MOCK ONLY (never runs in live mode). An in-memory SOS store so A2/A4 triage feels real in mock
 * mode: verify, duplicate, assign, escalate and "log a phone request" change the request and write
 * history entries. Every result keeps the exact contract shape.
 */
import type { RouteKey, RouteRes, SosDTO, TaskDTO } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';

type Override = (req: Request) => Promise<unknown> | unknown;
type AuditEntry = RouteRes<'audit'>[number];

const store = new Map<string, SosDTO>([[fixtures.getSos.id, { ...fixtures.getSos, receivedAt: Date.now() - 6 * 60_000, createdAt: Date.now() - 7 * 60_000 }]]);
const history = new Map<string, AuditEntry[]>();
let seq = 0;

/** "/api/v1/sos/sos-1/verify" → "sos-1" (the segment after "/sos/"). */
function sosId(req: Request): string {
  const parts = new URL(req.url).pathname.split('/');
  return decodeURIComponent(parts[parts.indexOf('sos') + 1] ?? '');
}

function current(id: string): SosDTO {
  return store.get(id) ?? { ...fixtures.getSos, id };
}

function log(id: string, action: string, actorName = 'DEOC Operator (demo)') {
  const list = history.get(id) ?? [];
  list.push({ id: `aud-mock-${++seq}`, actorKind: 'staff', actorName, action, entityType: 'sos', entityId: id, before: null, after: null, createdAt: Date.now() });
  history.set(id, list);
}

function save(next: SosDTO, action: string): SosDTO {
  store.set(next.id, next);
  log(next.id, action);
  return next;
}

export const triageOverrides: Partial<Record<RouteKey, Override>> = {
  getSos: (req) => current(sosId(req)),
  listSos: () => [...store.values()],
  listVolunteers: () => fixtures.listVolunteers,
  audit: (req) => {
    const id = new URL(req.url).searchParams.get('entityId') ?? '';
    return history.get(id) ?? [];
  },
  createSos: async (req) => {
    const b = (await req.json()) as Record<string, unknown>;
    const id = `sos-mock-${++seq}`;
    const village = fixtures.listVillages.find((v) => v.id === b.villageId);
    const now = Date.now();
    const phone = typeof b.callbackPhone === 'string' ? `+91${b.callbackPhone}` : null;
    return save({
      ...fixtures.createSos,
      id,
      clientId: String(b.clientId),
      source: 'phone_logged',
      villageId: String(b.villageId),
      villageName: village?.name ?? String(b.villageId),
      citizenId: null,
      callbackPhone: phone,
      type: b.type as SosDTO['type'],
      peopleCount: Number(b.peopleCount),
      vulnerability: b.vulnerability as SosDTO['vulnerability'],
      lat: null,
      lng: null,
      note: typeof b.note === 'string' ? b.note : null,
      priority: 'normal',
      status: 'received',
      assignedTo: null,
      createdAt: now,
      receivedAt: now,
      assignedAt: null,
      resolvedAt: null,
    }, 'sos.create');
  },
  verifySos: (req) => save({ ...current(sosId(req)), status: 'verified' }, 'sos.verify'),
  duplicateSos: async (req) => {
    const b = (await req.json()) as { duplicateOf: string };
    return save({ ...current(sosId(req)), status: 'duplicate', duplicateOf: b.duplicateOf }, 'sos.duplicate');
  },
  escalateSos: async (req) => {
    const b = (await req.json()) as { to: SosDTO['escalatedTo'] };
    return save({ ...current(sosId(req)), status: 'escalated', escalatedTo: b.to }, 'sos.escalate');
  },
  assignSos: async (req) => {
    const b = (await req.json()) as { volunteerUserId: string; priority?: SosDTO['priority'] };
    const s = current(sosId(req));
    const vol = fixtures.listVolunteers.find((v) => v.id === b.volunteerUserId) ?? fixtures.listVolunteers[0]!;
    const now = Date.now();
    save({ ...s, status: 'assigned', priority: b.priority ?? s.priority, assignedTo: { userId: vol.id, name: vol.name }, assignedAt: now }, 'sos.assign');
    const task: TaskDTO = { ...fixtures.assignSos, id: `tsk-mock-${seq}`, sosId: s.id, villageId: s.villageId, villageName: s.villageName, assigneeUserId: vol.id, assigneeName: vol.name, createdAt: now };
    return task;
  },
};
