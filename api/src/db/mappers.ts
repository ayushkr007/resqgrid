// The only place where snake_case database rows become camelCase contract objects.
import type { z } from 'zod';
import {
  computeShelterStatus, HouseholdProfile, Supplies, Readiness, Facilities,
  type CitizenDTO, type ShelterDTO, type StaffUser, type VillageDTO, type Role, type JurisdictionType,
  type Lang, type CitizenCreatedVia,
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
    openNeeds: needs
      .filter((n) => n.status === 'open')
      .map((n) => ({ id: n.id, item: n.item, quantity: n.quantity, status: n.status, createdAt: n.created_at })),
  };
}
