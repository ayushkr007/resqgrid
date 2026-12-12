import type { RouteKey } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';

/**
 * MOCK ONLY (never runs in live mode). A5/A6 fixtures carry fixed 2026 timestamps; these shift
 * them to "now" so relative times, the timeline window and the SITREP window look real.
 */
const MIN = 60_000;
type Override = (req: Request) => Promise<unknown> | unknown;

export const reportOverrides: Partial<Record<RouteKey, Override>> = {
  ackCoverage: () => fixtures.ackCoverage.map((c) => ({ ...c, acknowledgedAt: c.acknowledgedAt === null ? null : Date.now() - 40 * MIN })),
  nudgeShelter: () => ({ sent: false }),
  villageTimeline: () => {
    const n = fixtures.villageTimeline.entries.length;
    return {
      ...fixtures.villageTimeline,
      entries: fixtures.villageTimeline.entries.map((e, i) => ({ ...e, at: Date.now() - (n - i) * 12 * MIN })),
    };
  },
  sitrep: async (req) => {
    const body = (await req.json()) as { from?: number; to?: number };
    return { ...fixtures.sitrep, from: body.from ?? Date.now() - 120 * MIN, to: body.to ?? Date.now(), generatedAt: Date.now() };
  },
};
