/**
 * MOCK ONLY (Phase 4, WEB FORK A): an in-memory shelter so F3 and C4 behave believably in mock
 * mode — updates change occupancy, supplies and the verified time. Live mode never runs this.
 */
import { computeShelterStatus, type RouteKey, type ShelterDTO } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';
import { MockError } from './mockError';

type Override = (req: Request) => Promise<unknown> | unknown;

let shelter: ShelterDTO = { ...fixtures.getShelter, lastVerifiedAt: Date.now() - 25 * 60_000 };
const seen = new Set<string>();
let needSeq = 1;

const current = (): ShelterDTO => ({ ...shelter, status: computeShelterStatus(shelter) });

/** Same rules as the server: over capacity is refused, a repeated clientId changes nothing. */
export function applyShelterUpdate(p: {
  clientId: string; shelterId: string; occupancy: number;
  supplies: NonNullable<ShelterDTO['supplies']>; readiness: NonNullable<ShelterDTO['readiness']>;
  newNeed?: { item: string; quantity: number };
}): { ok: true; duplicate: boolean } | { ok: false; message: string } {
  if (p.shelterId !== shelter.id) return { ok: false, message: 'Shelter not found' };
  if (seen.has(p.clientId)) return { ok: true, duplicate: true };
  if (p.occupancy > shelter.capacity) return { ok: false, message: 'Occupancy is more than capacity' };
  seen.add(p.clientId);
  const now = Date.now();
  shelter = {
    ...shelter,
    occupancy: p.occupancy,
    supplies: p.supplies,
    readiness: p.readiness,
    lastVerifiedAt: now,
    openNeeds: p.newNeed
      ? [{ id: `need-mock-${needSeq++}`, item: p.newNeed.item, quantity: p.newNeed.quantity, status: 'open', createdAt: now }, ...shelter.openNeeds]
      : shelter.openNeeds,
  };
  return { ok: true, duplicate: false };
}

export const shelterOverrides: Partial<Record<RouteKey, Override>> = {
  listShelters: () => [current()],
  getShelter: () => current(),
  // Same rule as the server: one request per 10 minutes.
  nudgeShelter: () => {
    const last = shelter.lastNudgedAt;
    if (last !== null && Date.now() - last < 10 * 60_000) {
      throw new MockError('CONFLICT', `Already asked ${Math.max(1, Math.round((Date.now() - last) / 60_000))} min ago`, 409);
    }
    shelter = { ...shelter, lastNudgedAt: Date.now() };
    return { sent: true };
  },
  updateShelter: async (req) => {
    applyShelterUpdate(await req.json());
    return current();
  },
};
