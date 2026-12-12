// Every closed vocabulary in ResQGrid. The SQLite CHECK constraints, the Zod schemas and the UI
// all derive from these arrays, so the database, the API and the screens cannot disagree.

export const SOS_STATUS = ['received', 'verified', 'assigned', 'in_progress', 'resolved', 'escalated', 'duplicate'] as const;
export type SosStatus = (typeof SOS_STATUS)[number];

export const TASK_STATUS = ['assigned', 'accepted', 'on_the_way', 'reached', 'resolved', 'needs_help', 'escalated'] as const;
export type TaskStatus = (typeof TASK_STATUS)[number];

/** Statuses a volunteer may move a task to (assigned is set only by the assign action). */
export const TASK_TO = ['accepted', 'on_the_way', 'reached', 'resolved', 'needs_help', 'escalated'] as const;
export type TaskTo = (typeof TASK_TO)[number];

export const ALERT_STATUS = ['draft', 'approved', 'published', 'cancelled', 'superseded'] as const;
export type AlertStatus = (typeof ALERT_STATUS)[number];

export const ALERT_SEVERITY = ['advisory', 'watch', 'warning', 'severe'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITY)[number];

export const SHELTER_STATUS = ['ready', 'filling', 'full', 'stale'] as const;
export type ShelterStatus = (typeof SHELTER_STATUS)[number];

export const SUPPLY_STATUS = ['ok', 'low', 'out'] as const;
export type SupplyStatus = (typeof SUPPLY_STATUS)[number];

export const SHELTER_NEED_STATUS = ['open', 'closed'] as const;

export const SOS_TYPE = ['evacuation', 'medical', 'food_water', 'trapped', 'other'] as const;
export type SosType = (typeof SOS_TYPE)[number];

export const SOS_PRIORITY = ['low', 'normal', 'high', 'critical'] as const;
export type SosPriority = (typeof SOS_PRIORITY)[number];

export const SOS_SOURCE = ['citizen_app', 'citizen_guest', 'volunteer_assisted', 'phone_logged'] as const;
export type SosSource = (typeof SOS_SOURCE)[number];

export const ESCALATE_TO = ['collector', 'seoc'] as const;
export type EscalateTo = (typeof ESCALATE_TO)[number];

export const PHASE = ['before', 'during', 'after'] as const;
export type Phase = (typeof PHASE)[number];

export const PROFILE_KEY = ['general', 'fisherfolk', 'farmer', 'elderly', 'disability', 'pregnant', 'children'] as const;
export type ProfileKey = (typeof PROFILE_KEY)[number];

export const LANG = ['or', 'en'] as const;
export type Lang = (typeof LANG)[number];

export const ACK_SOURCE = ['citizen', 'volunteer'] as const;
export type AckSource = (typeof ACK_SOURCE)[number];

/** Village acknowledgement: acknowledged = volunteer confirmed (green), citizens_only (amber), pending (red). */
export const ACK_COVERAGE_STATUS = ['acknowledged', 'citizens_only', 'pending'] as const;
export type AckCoverageStatus = (typeof ACK_COVERAGE_STATUS)[number];

export const SYNC_ITEM_KIND = ['sos.create', 'ack.confirm', 'shelter.update', 'task.update'] as const;
export type SyncItemKind = (typeof SYNC_ITEM_KIND)[number];

export const SYNC_RESULT = ['accepted', 'duplicate', 'rejected'] as const;
export type SyncResult = (typeof SYNC_RESULT)[number];

export const JURISDICTION_TYPE = ['district', 'block', 'gp', 'village'] as const;
export type JurisdictionType = (typeof JURISDICTION_TYPE)[number];

/** Higher number = wider area. */
export const JURISDICTION_LEVEL: Record<JurisdictionType, number> = { district: 4, block: 3, gp: 2, village: 1 };

export const ROLE = ['collector', 'deoc_officer', 'block_officer', 'volunteer', 'shelter_manager'] as const;
export type Role = (typeof ROLE)[number];

export const CONTROL_ROLES = ['collector', 'deoc_officer', 'block_officer'] as const satisfies readonly Role[];
export const FIELD_ROLES = ['volunteer', 'shelter_manager'] as const satisfies readonly Role[];

export const ACTOR_KIND = ['staff', 'citizen', 'guest'] as const;
export type ActorKind = (typeof ACTOR_KIND)[number];

export const CITIZEN_CREATED_VIA = ['otp', 'assisted'] as const;
export type CitizenCreatedVia = (typeof CITIZEN_CREATED_VIA)[number];

export const TIMELINE_KIND = [
  'alert.published', 'alert.cancelled', 'ack', 'sos.received', 'sos.verified', 'sos.assigned',
  'sos.escalated', 'sos.resolved', 'task.update', 'shelter.update',
] as const;
export type TimelineKind = (typeof TIMELINE_KIND)[number];
