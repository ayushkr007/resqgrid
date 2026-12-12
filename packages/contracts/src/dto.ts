import { z } from 'zod';
import {
  ACK_COVERAGE_STATUS, ACK_SOURCE, ALERT_SEVERITY, ALERT_STATUS, CITIZEN_CREATED_VIA, ESCALATE_TO,
  JURISDICTION_TYPE, LANG, PHASE, PROFILE_KEY, ROLE, SHELTER_NEED_STATUS, SHELTER_STATUS, SOS_PRIORITY,
  SOS_SOURCE, SOS_STATUS, SOS_TYPE, SUPPLY_STATUS, SYNC_RESULT, TASK_STATUS, TASK_TO, TIMELINE_KIND,
} from './enums';

// ── primitives ────────────────────────────────────────────────────────────────
// JSON is always camelCase. Times are epoch milliseconds.
export const Id = z.string().min(1);
export const Uuid = z.uuid();
export const MsDate = z.number().int().nonnegative();
export const IndianMobile = z.string().regex(/^[6-9]\d{9}$/, { error: 'Enter a 10-digit mobile number' });
export const OtpCode = z.string().regex(/^\d{6}$/, { error: 'Enter the 6-digit code' });
export const Lat = z.number().min(6).max(38);
export const Lng = z.number().min(68).max(98);

export const Vulnerability = z.object({
  elderly: z.boolean().default(false),
  disability: z.boolean().default(false),
  pregnant: z.boolean().default(false),
  children: z.boolean().default(false),
});
export type Vulnerability = z.infer<typeof Vulnerability>;

/** Household profile = vulnerability flags + livelihood; drives which guidance cards show first. */
export const HouseholdProfile = Vulnerability.extend({
  fisherfolk: z.boolean().default(false),
  farmer: z.boolean().default(false),
});
export type HouseholdProfile = z.infer<typeof HouseholdProfile>;

export const Jurisdiction = z.object({ type: z.enum(JURISDICTION_TYPE), id: Id, name: z.string() });
export type Jurisdiction = z.infer<typeof Jurisdiction>;

const NamedRef = z.object({ id: Id, name: z.string(), nameOr: z.string() });

// ── health ────────────────────────────────────────────────────────────────────
export const HealthRes = z.object({ dbOk: z.boolean(), lastMigration: z.string().nullable(), demoMode: z.boolean() });

// ── geo ───────────────────────────────────────────────────────────────────────
export const VillageDTO = z.object({
  id: Id, name: z.string(), nameOr: z.string(), lat: Lat, lng: Lng,
  gp: NamedRef, block: NamedRef, district: NamedRef,
});
export type VillageDTO = z.infer<typeof VillageDTO>;

export const GeoTreeRes = z.array(NamedRef.extend({
  blocks: z.array(NamedRef.extend({
    gps: z.array(NamedRef.extend({
      villages: z.array(NamedRef.extend({ lat: Lat, lng: Lng })),
    })),
  })),
}));

// ── auth: staff ───────────────────────────────────────────────────────────────
export const LoginReq = z.object({ identifier: z.string().min(3), password: z.string().min(6) });
export const DemoSwitchReq = z.object({ identifier: z.string().min(3) });
export const StaffUser = z.object({ id: Id, name: z.string(), role: z.enum(ROLE), jurisdiction: Jurisdiction });
export type StaffUser = z.infer<typeof StaffUser>;
export const LoginRes = z.object({ token: z.string(), expiresAt: MsDate, user: StaffUser });

// ── auth: citizen and guest ───────────────────────────────────────────────────
export const CitizenOtpReq = z.object({ phone: IndianMobile, lang: z.enum(LANG) });
export const CitizenOtpRes = z.object({
  otpRequestId: Id,
  expiresAt: MsDate,
  resendAfterSec: z.number().int(),
  /** Present only when DEMO_MODE=true. Never returned in a pilot. */
  demoOtp: OtpCode.optional(),
});
export const CitizenVerifyReq = z.object({ otpRequestId: Id, phone: IndianMobile, otp: OtpCode, deviceId: Uuid });

export const CitizenDTO = z.object({
  id: Id,
  phoneMasked: z.string(),
  name: z.string().nullable(),
  villageId: Id.nullable(),
  lang: z.enum(LANG),
  profile: HouseholdProfile,
  createdVia: z.enum(CITIZEN_CREATED_VIA),
  createdAt: MsDate,
});
export type CitizenDTO = z.infer<typeof CitizenDTO>;

export const CitizenVerifyRes = z.object({ token: z.string(), expiresAt: MsDate, isNew: z.boolean(), citizen: CitizenDTO });
export const CitizenProfileReq = z.object({
  name: z.string().trim().max(80).optional(),
  villageId: Id,
  lang: z.enum(LANG),
  profile: HouseholdProfile,
});
export const AssistedSignupReq = z.object({
  phone: IndianMobile,
  name: z.string().trim().min(1).max(80),
  villageId: Id,
  lang: z.enum(LANG),
  profile: HouseholdProfile,
});
export const GuestReq = z.object({ deviceId: Uuid, villageId: Id, lang: z.enum(LANG) });
export const GuestRes = z.object({ token: z.string(), expiresAt: MsDate });

// ── token claims: the only JWT shapes either side may read ────────────────────
export const StaffClaims = z.object({
  kind: z.literal('staff'), sub: Id, role: z.enum(ROLE), jType: z.enum(JURISDICTION_TYPE), jId: Id,
});
export const CitizenClaims = z.object({ kind: z.literal('citizen'), sub: Id, deviceId: Uuid });
export const GuestClaims = z.object({ kind: z.literal('guest'), deviceId: Uuid, villageId: Id });
export const Claims = z.discriminatedUnion('kind', [StaffClaims, CitizenClaims, GuestClaims]);
export type StaffClaims = z.infer<typeof StaffClaims>;
export type CitizenClaims = z.infer<typeof CitizenClaims>;
export type GuestClaims = z.infer<typeof GuestClaims>;
export type Claims = z.infer<typeof Claims>;

// ── alerts and guidance ───────────────────────────────────────────────────────
export const GuidanceInput = z.object({
  phase: z.enum(PHASE),
  profileKey: z.enum(PROFILE_KEY),
  lang: z.enum(LANG),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(2000),
  audioUrl: z.string().max(500).optional(),
});

export const GuidanceDTO = GuidanceInput.extend({
  id: Id,
  alertId: Id,
  audioUrl: z.string().nullable(),
  aiDrafted: z.boolean(),
  reviewedBy: z.string().nullable(),
  reviewedAt: MsDate.nullable(),
});
export type GuidanceDTO = z.infer<typeof GuidanceDTO>;

export const CreateAlertReq = z.object({
  source: z.string().trim().min(1).max(200),
  severity: z.enum(ALERT_SEVERITY),
  title: z.string().trim().min(1).max(200),
  titleOr: z.string().trim().min(1).max(200),
  originalText: z.string().trim().min(1).max(5000),
  issuedAt: MsDate,
  expiresAt: MsDate,
  targetVillageIds: z.array(Id).min(1),
  guidance: z.array(GuidanceInput).optional(),
}).refine((a) => a.expiresAt > a.issuedAt, { error: 'Expiry must be after issue time', path: ['expiresAt'] });

export const CancelAlertReq = z.object({ reason: z.string().trim().min(3).max(300) });

export const AlertDTO = z.object({
  id: Id,
  source: z.string(),
  severity: z.enum(ALERT_SEVERITY),
  title: z.string(),
  titleOr: z.string(),
  originalText: z.string(),
  issuedAt: MsDate,
  expiresAt: MsDate,
  status: z.enum(ALERT_STATUS),
  /** Always true in v1. Every alert is a drill. */
  demoSimulated: z.literal(true),
  createdBy: z.string(),
  approvedBy: z.string().nullable(),
  approvedAt: MsDate.nullable(),
  publishedAt: MsDate.nullable(),
  cancelReason: z.string().nullable(),
  targetVillageIds: z.array(Id),
  guidance: z.array(GuidanceDTO),
});
export type AlertDTO = z.infer<typeof AlertDTO>;

// ── acknowledgements ──────────────────────────────────────────────────────────
export const AckReq = z.object({ clientId: Uuid, alertId: Id, villageId: Id, source: z.enum(ACK_SOURCE) });
export const AckDTO = z.object({
  id: Id, alertId: Id, villageId: Id, source: z.enum(ACK_SOURCE), createdAt: MsDate, duplicate: z.boolean(),
});
export const AckCoverageEntry = z.object({
  villageId: Id,
  villageName: z.string(),
  villageNameOr: z.string(),
  status: z.enum(ACK_COVERAGE_STATUS),
  citizenCount: z.number().int().nonnegative(),
  volunteerConfirmed: z.boolean(),
  acknowledgedAt: MsDate.nullable(),
});
export type AckCoverageEntry = z.infer<typeof AckCoverageEntry>;

// ── SOS ───────────────────────────────────────────────────────────────────────
export const CreateSosReq = z.object({
  clientId: Uuid,
  villageId: Id,
  type: z.enum(SOS_TYPE),
  peopleCount: z.number().int().min(1).max(200),
  vulnerability: Vulnerability,
  lat: Lat.optional(),
  lng: Lng.optional(),
  note: z.string().trim().max(500).optional(),
  /** Staff only (phone_logged / volunteer_assisted). Citizens never send it. */
  callbackPhone: IndianMobile.optional(),
});
export type CreateSosReq = z.infer<typeof CreateSosReq>;

export const SosDTO = z.object({
  id: Id,
  clientId: z.string(),
  source: z.enum(SOS_SOURCE),
  villageId: Id,
  villageName: z.string(),
  citizenId: Id.nullable(),
  /** Staff responses only; masked for volunteers who are not assigned. */
  callbackPhone: z.string().nullable(),
  type: z.enum(SOS_TYPE),
  peopleCount: z.number().int(),
  vulnerability: Vulnerability,
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  note: z.string().nullable(),
  priority: z.enum(SOS_PRIORITY),
  status: z.enum(SOS_STATUS),
  duplicateOf: Id.nullable(),
  escalatedTo: z.enum(ESCALATE_TO).nullable(),
  assignedTo: z.object({ userId: Id, name: z.string() }).nullable(),
  createdAt: MsDate,
  receivedAt: MsDate,
  assignedAt: MsDate.nullable(),
  resolvedAt: MsDate.nullable(),
});
export type SosDTO = z.infer<typeof SosDTO>;

/** What the citizen app (C6) reads about its own requests. */
export const MySosDTO = z.object({
  id: Id,
  clientId: z.string(),
  type: z.enum(SOS_TYPE),
  peopleCount: z.number().int(),
  status: z.enum(SOS_STATUS),
  assigneeName: z.string().nullable(),
  timeline: z.array(z.object({ status: z.enum(SOS_STATUS), at: MsDate })),
});
export type MySosDTO = z.infer<typeof MySosDTO>;

export const AssignSosReq = z.object({ volunteerUserId: Id, priority: z.enum(SOS_PRIORITY).optional() });

/** A volunteer the control room can assign, with distance hints for A4. */
export const VolunteerDTO = z.object({
  id: Id,
  name: z.string(),
  villageId: Id,
  villageName: z.string(),
  /** Tasks not yet resolved: lets the officer spread the load. */
  openTasks: z.number().int().nonnegative(),
  /** Straight-line distance from the requested village in metres, when a villageId was given. */
  distanceM: z.number().int().nonnegative().nullable(),
});
export type VolunteerDTO = z.infer<typeof VolunteerDTO>;
export const MarkDuplicateReq = z.object({ duplicateOf: Id });
export const EscalateSosReq = z.object({ reason: z.string().trim().min(3).max(300), to: z.enum(ESCALATE_TO) });

// ── tasks ─────────────────────────────────────────────────────────────────────
export const TaskDTO = z.object({
  id: Id,
  sosId: Id.nullable(),
  villageId: Id,
  villageName: z.string(),
  assigneeUserId: Id,
  assigneeName: z.string(),
  assignedByName: z.string(),
  title: z.string(),
  titleOr: z.string(),
  priority: z.enum(SOS_PRIORITY),
  status: z.enum(TASK_STATUS),
  location: z.object({ lat: z.number(), lng: z.number() }).nullable(),
  callbackPhone: z.string().nullable(),
  outcomeNote: z.string().nullable(),
  photoUrl: z.string().nullable(),
  createdAt: MsDate,
  acceptedAt: MsDate.nullable(),
  reachedAt: MsDate.nullable(),
  resolvedAt: MsDate.nullable(),
});
export type TaskDTO = z.infer<typeof TaskDTO>;

export const TransitionTaskReq = z.object({
  to: z.enum(TASK_TO),
  note: z.string().trim().max(500).optional(),
  photoUrl: z.string().max(500).optional(),
}).refine((t) => t.to !== 'resolved' || (t.note !== undefined && t.note.length > 0), {
  error: 'An outcome note is required to resolve a task', path: ['note'],
});

// ── shelters ──────────────────────────────────────────────────────────────────
export const Supplies = z.object({
  food: z.enum(SUPPLY_STATUS), water: z.enum(SUPPLY_STATUS), med: z.enum(SUPPLY_STATUS),
  power: z.enum(SUPPLY_STATUS), toilets: z.enum(SUPPLY_STATUS),
});
export const Readiness = z.object({ doors: z.boolean(), generator: z.boolean(), firstAid: z.boolean() });
export const Facilities = z.object({ water: z.boolean(), toilet: z.boolean(), medical: z.boolean(), power: z.boolean() });
export const ShelterNeed = z.object({
  id: Id, item: z.string(), quantity: z.number().int().positive(), status: z.enum(SHELTER_NEED_STATUS), createdAt: MsDate,
});

export const ShelterUpdateReq = z.object({
  clientId: Uuid,
  shelterId: Id,
  occupancy: z.number().int().min(0),
  supplies: Supplies,
  readiness: Readiness,
  note: z.string().trim().max(300).optional(),
  newNeed: z.object({ item: z.string().trim().min(1).max(100), quantity: z.number().int().positive().max(100000) }).optional(),
});

export const ShelterDTO = z.object({
  id: Id,
  villageId: Id,
  name: z.string(),
  nameOr: z.string(),
  lat: Lat,
  lng: Lng,
  capacity: z.number().int().positive(),
  occupancy: z.number().int().nonnegative(),
  status: z.enum(SHELTER_STATUS),
  facilities: Facilities,
  supplies: Supplies.nullable(),
  readiness: Readiness.nullable(),
  lastVerifiedAt: MsDate.nullable(),
  managerName: z.string().nullable(),
  /** When the control room last asked the manager to update ("Ask manager to update"). */
  lastNudgedAt: MsDate.nullable(),
  openNeeds: z.array(ShelterNeed),
});
export type ShelterDTO = z.infer<typeof ShelterDTO>;

// ── offline sync batch ────────────────────────────────────────────────────────
const syncItem = <K extends string, P extends z.ZodType>(kind: K, payload: P) =>
  z.object({ clientId: Uuid, kind: z.literal(kind), createdAt: MsDate, payload });

export const SosCreateItem = syncItem('sos.create', CreateSosReq);
export const AckItem = syncItem('ack.confirm', AckReq);
export const ShelterUpdateItem = syncItem('shelter.update', ShelterUpdateReq);
export const TaskUpdateItem = syncItem('task.update', z.object({
  taskId: Id,
  to: z.enum(TASK_TO),
  note: z.string().trim().max(500).optional(),
  photoUrl: z.string().max(500).optional(),
}));

export const SyncItem = z.discriminatedUnion('kind', [SosCreateItem, AckItem, ShelterUpdateItem, TaskUpdateItem])
  .refine((i) => !('clientId' in i.payload) || i.payload.clientId === i.clientId, {
    error: 'item.clientId must equal payload.clientId',
  });
export type SyncItem = z.infer<typeof SyncItem>;

export const SyncReq = z.object({ deviceId: Uuid, items: z.array(SyncItem).min(1).max(50) });
export const SyncItemResult = z.object({
  clientId: Uuid,
  status: z.enum(SYNC_RESULT),
  serverId: z.string().optional(),
  error: z.object({ code: z.string(), message: z.string() }).optional(),
});
export const SyncRes = z.object({ results: z.array(SyncItemResult), serverTime: MsDate });

// ── dashboard ─────────────────────────────────────────────────────────────────
export const DashboardKpis = z.object({
  ackPct: z.number().min(0).max(1),
  ackNum: z.number().int(),
  ackDen: z.number().int(),
  sosOpen: z.number().int(),
  assignMedianSec: z.number().nullable(),
  sheltersVerified2h: z.number().int(),
  sheltersTotal: z.number().int(),
  sosResolved: z.number().int(),
});

const MapPin = z.object({ id: Id, lat: z.number(), lng: z.number(), label: z.string() });

export const ActivityEntry = z.object({
  id: Id, actorName: z.string(), action: z.string(), entityType: z.string(), entityId: z.string(), createdAt: MsDate,
});

export const DashboardRes = z.object({
  activeAlert: AlertDTO.omit({ guidance: true }).nullable(),
  kpis: DashboardKpis,
  map: z.object({
    villages: z.array(MapPin.extend({ ack: z.enum(ACK_COVERAGE_STATUS) })),
    shelters: z.array(MapPin.extend({ status: z.enum(SHELTER_STATUS) })),
    sos: z.array(MapPin.extend({ priority: z.enum(SOS_PRIORITY), status: z.enum(SOS_STATUS) })),
  }),
  queue: z.array(SosDTO),
  unacknowledged: z.array(AckCoverageEntry),
  activity: z.array(ActivityEntry),
});
export type DashboardRes = z.infer<typeof DashboardRes>;

// ── timeline, SITREP, audit ───────────────────────────────────────────────────
export const TimelineEntry = z.object({
  id: Id, at: MsDate, kind: z.enum(TIMELINE_KIND), title: z.string(), actorName: z.string(),
  entityType: z.string(), entityId: z.string(),
});
export const TimelineRes = z.object({ villageId: Id, villageName: z.string(), entries: z.array(TimelineEntry) });

export const SitrepReq = z.object({
  jurisdictionId: Id,
  jurisdictionType: z.enum(JURISDICTION_TYPE),
  from: MsDate,
  to: MsDate,
}).refine((s) => s.to > s.from, { error: '"to" must be after "from"', path: ['to'] });

export const SitrepRes = z.object({
  jurisdiction: z.string(),
  from: MsDate,
  to: MsDate,
  verified: z.array(z.string()),
  unverified: z.array(z.string()),
  pending: z.array(z.string()),
  officers: z.array(z.object({ name: z.string(), role: z.string(), actions: z.number().int() })),
  generatedAt: MsDate,
});

export const AuditEntry = z.object({
  id: Id,
  actorKind: z.enum(['staff', 'citizen', 'guest', 'system']),
  actorName: z.string(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  createdAt: MsDate,
});

export const NudgeRes = z.object({ sent: z.boolean() });
