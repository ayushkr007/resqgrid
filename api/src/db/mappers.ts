// The only place where snake_case database rows become camelCase contract objects.
import type { z } from 'zod';
import {
  computeShelterStatus, HouseholdProfile, Supplies, Readiness, Facilities, Vulnerability,
  type AlertDTO, type AlertSeverity, type AlertStatus, type CitizenDTO, type GuidanceDTO, type ShelterDTO,
  type SosDTO, type StaffUser, type VillageDTO, type Role, type JurisdictionType, type Lang,
  type CitizenCreatedVia, type Phase, type ProfileKey, type SosPriority, type SosSource, type SosStatus,
  type SosType, type EscalateTo,
} from '@resqgrid/contracts';

// ── row shapes ────────────────────────────────────────────────────────────────
export interface VillageRow {
  id: string; name: string; name_or: string; lat: number; lng: number;
  gp_id: string; gp_name: string; gp_name_or: string;
  block_id: string; block_name: string; block_name_or: string;
  district_id: string; district_name: string; district_name_or: string;
}

export interface UserRow {
  id: string; identifier: string; name: string; password_hash: string; role: Role;
  jurisdiction_type: JurisdictionType; jurisdiction_id: string; created_at: number;
}

export interface CitizenRow {
  id: string; phone: string; name: string | null; village_id: string | null; lang: Lang;
  profile_json: string; created_via: CitizenCreatedVia; verified_by_user_id: string | null;
  created_at: number; last_login_at: number | null;
}

export interface ShelterRow {
  id: string; village_id: string; manager_user_id: string | null; manager_name?: string | null;
  name: string; name_or: string; lat: number; lng: number; capacity: number; occupancy: number;
  facilities_json: string; supplies_json: string | null; readiness_json: string | null; last_verified_at: number | null;
  /** Added by migration 002; absent on a row read before it ran. */
  last_nudged_at?: number | null;
}

export interface ShelterNeedRow {
  id: string; shelter_id: string; item: string; quantity: number; status: 'open' | 'closed'; created_at: number;
}

/** SQL that selects a VillageRow; append WHERE / ORDER as needed. */
export const VILLAGE_SELECT = `
  SELECT v.id, v.name, v.name_or, v.lat, v.lng,
         g.id AS gp_id, g.name AS gp_name, g.name_or AS gp_name_or,
         b.id AS block_id, b.name AS block_name, b.name_or AS block_name_or,
         d.id AS district_id, d.name AS district_name, d.name_or AS district_name_or
  FROM villages v
  JOIN gram_panchayats g ON g.id = v.gp_id
  JOIN blocks b ON b.id = g.block_id
  JOIN districts d ON d.id = b.district_id`;

// ── helpers ───────────────────────────────────────────────────────────────────
function parseJson<T>(schema: z.ZodType<T>, text: string | null): T | null {
  if (text === null) return null;
  return schema.parse(JSON.parse(text));
}

/** +919000000001 → "+91 90•••••001" */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/^\+91/, '');
  if (digits.length !== 10) return '•••';
  return `+91 ${digits.slice(0, 2)}•••••${digits.slice(7)}`;
}

/** 9000000001 or +919000000001 → +919000000001 */
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  return `+91${digits}`;
}

// ── mappers ───────────────────────────────────────────────────────────────────
export function mapVillage(r: VillageRow): VillageDTO {
  return {
    id: r.id, name: r.name, nameOr: r.name_or, lat: r.lat, lng: r.lng,
    gp: { id: r.gp_id, name: r.gp_name, nameOr: r.gp_name_or },
    block: { id: r.block_id, name: r.block_name, nameOr: r.block_name_or },
    district: { id: r.district_id, name: r.district_name, nameOr: r.district_name_or },
  };
}

export function mapStaffUser(r: UserRow, jurisdictionName: string): StaffUser {
  return {
    id: r.id, name: r.name, role: r.role,
    jurisdiction: { type: r.jurisdiction_type, id: r.jurisdiction_id, name: jurisdictionName },
  };
}

export function mapCitizen(r: CitizenRow): CitizenDTO {
  return {
    id: r.id,
    phoneMasked: maskPhone(r.phone),
    name: r.name,
    villageId: r.village_id,
    lang: r.lang,
    profile: HouseholdProfile.parse(JSON.parse(r.profile_json)),
    createdVia: r.created_via,
    createdAt: r.created_at,
  };
}

export function mapShelter(r: ShelterRow, needs: ShelterNeedRow[] = [], now = Date.now()): ShelterDTO {
  return {
    id: r.id,
    villageId: r.village_id,
    name: r.name,
    nameOr: r.name_or,
    lat: r.lat,
    lng: r.lng,
    capacity: r.capacity,
    occupancy: r.occupancy,
    status: computeShelterStatus({ occupancy: r.occupancy, capacity: r.capacity, lastVerifiedAt: r.last_verified_at }, now),
    facilities: Facilities.parse(JSON.parse(r.facilities_json)),
    supplies: parseJson(Supplies, r.supplies_json),
    readiness: parseJson(Readiness, r.readiness_json),
    lastVerifiedAt: r.last_verified_at,
    managerName: r.manager_name ?? null,
    lastNudgedAt: r.last_nudged_at ?? null,
    openNeeds: needs
      .filter((n) => n.status === 'open')
      .map((n) => ({ id: n.id, item: n.item, quantity: n.quantity, status: n.status, createdAt: n.created_at })),
  };
}

// ── alerts and guidance ───────────────────────────────────────────────────────
export interface AlertRow {
  id: string; source: string; severity: AlertSeverity; title: string; title_or: string; original_text: string;
  issued_at: number; expires_at: number; status: AlertStatus; created_by: string; created_by_name: string | null;
  approved_by: string | null; approved_by_name: string | null; approved_at: number | null;
  published_at: number | null; cancel_reason: string | null; created_at: number;
}

/** SQL that selects an AlertRow with the creator and approver names. */
export const ALERT_SELECT = `
  SELECT a.*, cu.name AS created_by_name, au.name AS approved_by_name
  FROM alerts a
  LEFT JOIN users cu ON cu.id = a.created_by
  LEFT JOIN users au ON au.id = a.approved_by`;

export interface GuidanceRow {
  id: string; alert_id: string; phase: Phase; profile_key: ProfileKey; lang: Lang; title: string; body: string;
  audio_url: string | null; ai_drafted: 0 | 1; reviewed_by: string | null; reviewed_by_name: string | null; reviewed_at: number | null;
}

export const GUIDANCE_SELECT = `
  SELECT g.*, u.name AS reviewed_by_name
  FROM guidance_items g LEFT JOIN users u ON u.id = g.reviewed_by`;

export function mapGuidance(r: GuidanceRow): GuidanceDTO {
  return {
    id: r.id, alertId: r.alert_id, phase: r.phase, profileKey: r.profile_key, lang: r.lang,
    title: r.title, body: r.body, audioUrl: r.audio_url, aiDrafted: r.ai_drafted === 1,
    reviewedBy: r.reviewed_by_name ?? null, reviewedAt: r.reviewed_at,
  };
}

export function mapAlert(r: AlertRow, targetVillageIds: string[], guidance: GuidanceRow[]): AlertDTO {
  return {
    id: r.id, source: r.source, severity: r.severity, title: r.title, titleOr: r.title_or,
    originalText: r.original_text, issuedAt: r.issued_at, expiresAt: r.expires_at, status: r.status,
    demoSimulated: true,
    createdBy: r.created_by_name ?? r.created_by,
    approvedBy: r.approved_by_name ?? null,
    approvedAt: r.approved_at,
    publishedAt: r.published_at,
    cancelReason: r.cancel_reason,
    targetVillageIds,
    guidance: guidance.map(mapGuidance),
  };
}

// ── SOS ───────────────────────────────────────────────────────────────────────
export interface SosRow {
  id: string; client_id: string; source: SosSource; village_id: string; village_name: string;
  citizen_id: string | null; citizen_phone: string | null; callback_phone: string | null;
  type: SosType; people_count: number; vulnerability_json: string; lat: number | null; lng: number | null;
  note: string | null; priority: SosPriority; status: SosStatus; duplicate_of: string | null;
  escalated_to: EscalateTo | null; assignee_id: string | null; assignee_name: string | null;
  created_at: number; received_at: number; assigned_at: number | null; resolved_at: number | null;
}

/** SQL that selects an SosRow with village name, citizen phone and the latest task's assignee. */
export const SOS_SELECT = `
  SELECT s.*, v.name AS village_name, c.phone AS citizen_phone,
         (SELECT t.assignee_user_id FROM tasks t WHERE t.sos_id = s.id ORDER BY t.created_at DESC LIMIT 1) AS assignee_id,
         (SELECT u.name FROM tasks t JOIN users u ON u.id = t.assignee_user_id
           WHERE t.sos_id = s.id ORDER BY t.created_at DESC LIMIT 1) AS assignee_name
  FROM sos_requests s
  JOIN villages v ON v.id = s.village_id
  LEFT JOIN citizens c ON c.id = s.citizen_id`;

/** For control-room staff. `maskPhoneNumber` masks the call-back number (volunteers not assigned). */
export function mapSos(r: SosRow, opts: { maskPhoneNumber?: boolean } = {}): SosDTO {
  const phone = r.callback_phone ?? r.citizen_phone;
  return {
    id: r.id, clientId: r.client_id, source: r.source, villageId: r.village_id, villageName: r.village_name,
    citizenId: r.citizen_id,
    callbackPhone: phone === null ? null : opts.maskPhoneNumber ? maskPhone(phone) : phone,
    type: r.type, peopleCount: r.people_count,
    vulnerability: Vulnerability.parse(JSON.parse(r.vulnerability_json)),
    lat: r.lat, lng: r.lng, note: r.note, priority: r.priority, status: r.status,
    duplicateOf: r.duplicate_of, escalatedTo: r.escalated_to,
    assignedTo: r.assignee_id && r.assignee_name ? { userId: r.assignee_id, name: r.assignee_name } : null,
    createdAt: r.created_at, receivedAt: r.received_at, assignedAt: r.assigned_at, resolvedAt: r.resolved_at,
  };
}
