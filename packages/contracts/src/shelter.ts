import type { ShelterStatus } from './enums';

/** A shelter not verified for this long shows "Not verified recently". */
export const STALE_AFTER_MS = 2 * 60 * 60 * 1000;

/**
 * The single shelter status rule, used by the server and the client.
 * Order: full, then stale, then filling, then ready. Status is never stored; it is always computed.
 */
export function computeShelterStatus(
  s: { occupancy: number; capacity: number; lastVerifiedAt: number | null },
  now: number = Date.now(),
): ShelterStatus {
  if (s.occupancy >= s.capacity) return 'full';
  if (s.lastVerifiedAt === null || now - s.lastVerifiedAt > STALE_AFTER_MS) return 'stale';
  return s.occupancy > 0 ? 'filling' : 'ready';
}
