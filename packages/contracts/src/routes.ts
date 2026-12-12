import { z } from 'zod';
import * as d from './dto';
import type { Role } from './enums';

/**
 * Who may call a route.
 * - public:   no token
 * - device:   citizen or guest token (+ X-Device-Id)
 * - citizen:  citizen token only
 * - staff:    staff token; `roles` narrows it further
 * - any:      device or staff token
 */
export type RouteAuth = 'public' | 'device' | 'citizen' | 'staff' | 'any';
export type Method = 'GET' | 'POST' | 'PUT';

export interface RouteDef {
  method: Method;
  /** Path under /api/v1. `:name` segments are filled from `params`. */
  path: string;
  auth: RouteAuth;
  roles?: readonly Role[];
  /** Extra notes the server enforces (ownership, area, demo mode). */
  note?: string;
  params?: z.ZodType;
  query?: z.ZodType;
  req?: z.ZodType;
  res: z.ZodType;
}

const r = <T extends RouteDef>(def: T) => def;
const IdParam = z.object({ id: d.Id });
const CONTROL = ['collector', 'deoc_officer', 'block_officer'] as const;
const TRIAGE = ['deoc_officer', 'block_officer'] as const;
const DRAFTERS = ['deoc_officer', 'collector'] as const;

export const routes = {
  // ── health ──
  health: r({ method: 'GET', path: '/health', auth: 'public', res: d.HealthRes }),

  // ── auth: staff ──
  login: r({ method: 'POST', path: '/auth/login', auth: 'public', req: d.LoginReq, res: d.LoginRes }),
  demoSwitch: r({ method: 'POST', path: '/auth/demo-switch', auth: 'public', note: 'DEMO_MODE only', req: d.DemoSwitchReq, res: d.LoginRes }),

  // ── auth: citizen and guest ──
  citizenOtp: r({ method: 'POST', path: '/auth/citizen/otp', auth: 'public', note: 'rate-limited per phone', req: d.CitizenOtpReq, res: d.CitizenOtpRes }),
  citizenVerify: r({ method: 'POST', path: '/auth/citizen/verify', auth: 'public', req: d.CitizenVerifyReq, res: d.CitizenVerifyRes }),
  guest: r({ method: 'POST', path: '/auth/guest', auth: 'public', req: d.GuestReq, res: d.GuestRes }),

  // ── citizen profile ──
  citizenMe: r({ method: 'GET', path: '/citizen/me', auth: 'citizen', res: d.CitizenDTO }),
  citizenUpdate: r({ method: 'PUT', path: '/citizen/me', auth: 'citizen', req: d.CitizenProfileReq, res: d.CitizenDTO }),
  assistedSignup: r({ method: 'POST', path: '/citizen/assisted', auth: 'staff', roles: ['volunteer'], req: d.AssistedSignupReq, res: d.CitizenDTO }),

  // ── geo ──
  listVillages: r({ method: 'GET', path: '/geo/villages', auth: 'public', query: z.object({ q: z.string().max(80).optional() }), res: z.array(d.VillageDTO) }),
  geoTree: r({ method: 'GET', path: '/geo/tree', auth: 'staff', note: 'limited to the user area', res: d.GeoTreeRes }),

  // ── alerts and guidance ──
  createAlert: r({ method: 'POST', path: '/alerts', auth: 'staff', roles: DRAFTERS, req: d.CreateAlertReq, res: d.AlertDTO }),
  listAlerts: r({ method: 'GET', path: '/alerts', auth: 'staff', res: z.array(d.AlertDTO) }),
  getAlert: r({ method: 'GET', path: '/alerts/:id', auth: 'staff', params: IdParam, res: d.AlertDTO }),
  updateAlert: r({ method: 'PUT', path: '/alerts/:id', auth: 'staff', roles: DRAFTERS, note: 'draft only', params: IdParam, req: d.CreateAlertReq, res: d.AlertDTO }),
  approveAlert: r({ method: 'POST', path: '/alerts/:id/approve', auth: 'staff', roles: ['collector'], note: 'draft only', params: IdParam, res: d.AlertDTO }),
  publishAlert: r({ method: 'POST', path: '/alerts/:id/publish', auth: 'staff', roles: DRAFTERS, note: 'approved only', params: IdParam, res: d.AlertDTO }),
  cancelAlert: r({ method: 'POST', path: '/alerts/:id/cancel', auth: 'staff', roles: ['collector'], params: IdParam, req: d.CancelAlertReq, res: d.AlertDTO }),
  activeAlert: r({ method: 'GET', path: '/alerts/active', auth: 'any', query: z.object({ villageId: d.Id }), res: d.AlertDTO.nullable() }),
  draftGuidance: r({ method: 'POST', path: '/alerts/:id/guidance/draft', auth: 'staff', roles: ['deoc_officer'], note: 'P1; AI draft, unreviewed', params: IdParam, res: z.array(d.GuidanceDTO) }),
  reviewGuidance: r({ method: 'PUT', path: '/guidance/:id', auth: 'staff', roles: DRAFTERS, params: IdParam, req: d.GuidanceInput, res: d.GuidanceDTO }),

  // ── acknowledgements ──
  createAck: r({ method: 'POST', path: '/ack', auth: 'any', note: 'device, or volunteer for source=volunteer', req: d.AckReq, res: d.AckDTO }),
  ackCoverage: r({ method: 'GET', path: '/ack/coverage', auth: 'staff', query: z.object({ alertId: d.Id, jurisdictionId: d.Id }), res: z.array(d.AckCoverageEntry) }),

  // ── SOS ──
  createSos: r({ method: 'POST', path: '/sos', auth: 'any', note: 'source derived from the actor', req: d.CreateSosReq, res: d.SosDTO }),
  listSos: r({ method: 'GET', path: '/sos', auth: 'staff', roles: CONTROL, query: z.object({ jurisdictionId: d.Id, status: z.string().optional() }), res: z.array(d.SosDTO) }),
  mySos: r({ method: 'GET', path: '/sos/mine', auth: 'device', res: z.array(d.MySosDTO) }),
  getSos: r({ method: 'GET', path: '/sos/:id', auth: 'staff', roles: CONTROL, params: IdParam, res: d.SosDTO }),
  verifySos: r({ method: 'POST', path: '/sos/:id/verify', auth: 'staff', roles: TRIAGE, params: IdParam, res: d.SosDTO }),
  duplicateSos: r({ method: 'POST', path: '/sos/:id/duplicate', auth: 'staff', roles: TRIAGE, params: IdParam, req: d.MarkDuplicateReq, res: d.SosDTO }),
  assignSos: r({ method: 'POST', path: '/sos/:id/assign', auth: 'staff', roles: TRIAGE, params: IdParam, req: d.AssignSosReq, res: d.TaskDTO }),
  listVolunteers: r({ method: 'GET', path: '/volunteers', auth: 'staff', roles: TRIAGE, note: 'limited to the user area; nearest first when villageId is given', query: z.object({ villageId: d.Id.optional() }), res: z.array(d.VolunteerDTO) }),
  escalateSos: r({ method: 'POST', path: '/sos/:id/escalate', auth: 'staff', roles: TRIAGE, params: IdParam, req: d.EscalateSosReq, res: d.SosDTO }),

  // ── tasks ──
  myTasks: r({ method: 'GET', path: '/tasks/mine', auth: 'staff', roles: ['volunteer'], res: z.array(d.TaskDTO) }),
  getTask: r({ method: 'GET', path: '/tasks/:id', auth: 'staff', note: 'volunteer: own tasks only', params: IdParam, res: d.TaskDTO }),
  transitionTask: r({ method: 'POST', path: '/tasks/:id/transition', auth: 'staff', roles: ['volunteer'], note: 'assignee only', params: IdParam, req: d.TransitionTaskReq, res: d.TaskDTO }),

  // ── shelters ──
  listShelters: r({ method: 'GET', path: '/shelters', auth: 'public', query: z.object({ villageId: d.Id.optional() }), res: z.array(d.ShelterDTO) }),
  getShelter: r({ method: 'GET', path: '/shelters/:id', auth: 'public', params: IdParam, res: d.ShelterDTO }),
  updateShelter: r({ method: 'POST', path: '/shelters/:id/update', auth: 'staff', roles: ['shelter_manager'], note: 'own shelter only', params: IdParam, req: d.ShelterUpdateReq, res: d.ShelterDTO }),
  nudgeShelter: r({ method: 'POST', path: '/shelters/:id/nudge', auth: 'staff', roles: TRIAGE, note: 'P1', params: IdParam, res: d.NudgeRes }),

  // ── sync ──
  sync: r({ method: 'POST', path: '/sync', auth: 'any', note: 'per-item permission checks', req: d.SyncReq, res: d.SyncRes }),

  // ── dashboard, timeline, SITREP, audit ──
  dashboard: r({ method: 'GET', path: '/dashboard', auth: 'staff', roles: CONTROL, query: z.object({ jurisdictionId: d.Id }), res: d.DashboardRes }),
  villageTimeline: r({ method: 'GET', path: '/timeline/village/:id', auth: 'staff', roles: CONTROL, params: IdParam, query: z.object({ from: z.coerce.number().int().optional(), to: z.coerce.number().int().optional() }), res: d.TimelineRes }),
  sitrep: r({ method: 'POST', path: '/sitrep', auth: 'staff', roles: CONTROL, req: d.SitrepReq, res: d.SitrepRes }),
  audit: r({ method: 'GET', path: '/audit', auth: 'staff', roles: CONTROL, query: z.object({ entityType: z.string(), entityId: d.Id }), res: z.array(d.AuditEntry) }),
} as const satisfies Record<string, RouteDef>;

export type Routes = typeof routes;
export type RouteKey = keyof Routes;

type Infer<T> = T extends z.ZodType ? z.infer<T> : undefined;
type Input<T> = T extends z.ZodType ? z.input<T> : undefined;
export type RouteRes<K extends RouteKey> = Infer<Routes[K]['res']>;
export type RouteReq<K extends RouteKey> = Routes[K] extends { req: infer R } ? Input<R> : undefined;
export type RouteParams<K extends RouteKey> = Routes[K] extends { params: infer P } ? Input<P> : undefined;
export type RouteQuery<K extends RouteKey> = Routes[K] extends { query: infer Q } ? Input<Q> : undefined;

export const API_PREFIX = '/api/v1';

/** Fills `:id` style segments. Throws if a parameter is missing, so typos fail loudly. */
export function buildPath(path: string, params?: Record<string, string | number>): string {
  return path.replace(/:([A-Za-z]+)/g, (_, name: string) => {
    const v = params?.[name];
    if (v === undefined) throw new Error(`Missing path parameter "${name}" for ${path}`);
    return encodeURIComponent(String(v));
  });
}
