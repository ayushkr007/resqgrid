import type { ShelterDTO, ShelterStatus, SupplyStatus } from '@resqgrid/contracts';
import { distanceKm } from './geo';

export const SUPPLY_KEYS = ['food', 'water', 'med', 'power', 'toilets'] as const;
export type SupplyKey = (typeof SUPPLY_KEYS)[number];
export const SUPPLY_LEVELS: readonly SupplyStatus[] = ['ok', 'low', 'out'];

export const READINESS_KEYS = ['doors', 'generator', 'firstAid'] as const;
export type ReadinessKey = (typeof READINESS_KEYS)[number];

export const FACILITY_KEYS = ['water', 'toilet', 'medical', 'power'] as const;

/** What the shelter manager edits on F3. */
export interface ShelterForm {
  occupancy: number;
  supplies: Record<SupplyKey, SupplyStatus>;
  readiness: Record<ReadinessKey, boolean>;
  note: string;
  needItem: string;
  needQty: string;
}

/** Whole people only, never below 0. Above capacity is allowed in the field but flagged by validateOccupancy. */
export function clampOccupancy(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n));
}

export type OccupancyProblem = 'negative' | 'over' | null;

export function validateOccupancy(n: number, capacity: number): OccupancyProblem {
  if (!Number.isFinite(n) || n < 0) return 'negative';
  if (n > capacity) return 'over';
  return null;
}

/** ok → low → out → ok (for a single "tap to change" control and tests). */
export function nextSupply(s: SupplyStatus): SupplyStatus {
  return SUPPLY_LEVELS[(SUPPLY_LEVELS.indexOf(s) + 1) % SUPPLY_LEVELS.length]!;
}

/** Prefill F3 from the shelter's current values (unknown supplies start as OK, checklist unticked). */
export function formFromShelter(s: Pick<ShelterDTO, 'occupancy' | 'supplies' | 'readiness'>): ShelterForm {
  return {
    occupancy: s.occupancy,
    supplies: { food: 'ok', water: 'ok', med: 'ok', power: 'ok', toilets: 'ok', ...(s.supplies ?? {}) },
    readiness: { doors: false, generator: false, firstAid: false, ...(s.readiness ?? {}) },
    note: '',
    needItem: '',
    needQty: '',
  };
}

/** A supplies request is sent only when both an item and a positive whole quantity are given. */
export function parseNeed(item: string, qty: string): { item: string; quantity: number } | null {
  const name = item.trim();
  const n = Number(qty);
  if (!name || !Number.isInteger(n) || n <= 0) return null;
  return { item: name.slice(0, 100), quantity: Math.min(n, 100_000) };
}

/** F3 form → ShelterUpdateReq. The same clientId is the outbox key and the payload's clientId. */
export function buildShelterPayload(form: ShelterForm, shelterId: string, clientId: string) {
  const need = parseNeed(form.needItem, form.needQty);
  const note = form.note.trim();
  return {
    clientId,
    shelterId,
    occupancy: clampOccupancy(form.occupancy),
    supplies: { ...form.supplies },
    readiness: { ...form.readiness },
    ...(note ? { note: note.slice(0, 300) } : {}),
    ...(need ? { newNeed: need } : {}),
  };
}

/** The manager's own shelter: the one they manage by name, else the only shelter in their village. */
export function pickManagerShelter<T extends Pick<ShelterDTO, 'managerName'>>(shelters: readonly T[], managerName: string | null | undefined): T | null {
  const mine = managerName ? shelters.find((s) => s.managerName === managerName) : undefined;
  if (mine) return mine;
  return shelters.length === 1 ? shelters[0]! : null;
}

/** Nearest first; without a reference point the original order is kept and km is null. */
export function sortByDistance<T extends { lat: number; lng: number }>(items: readonly T[], from: { lat: number; lng: number } | null): { item: T; km: number | null }[] {
  if (!from) return items.map((item) => ({ item, km: null }));
  return items
    .map((item) => ({ item, km: distanceKm(from, item) }))
    .sort((a, b) => a.km - b.km);
}

/** Percentage for the capacity bar (0–100). */
export function fillPct(occupancy: number, capacity: number): number {
  if (capacity <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((occupancy / capacity) * 100)));
}

/** True when the "Not verified recently" warning must show instead of the verified time. */
export function isUnverified(status: ShelterStatus, lastVerifiedAt: number | null): boolean {
  return status === 'stale' || lastVerifiedAt === null;
}
