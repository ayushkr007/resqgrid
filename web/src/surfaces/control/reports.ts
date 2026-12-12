import {
  STALE_AFTER_MS, type AckCoverageEntry, type JurisdictionType, type RouteRes, type TimelineKind,
} from '@resqgrid/contracts';
import type { IconName } from '../../components/Icon';

/** Pure helpers for A5 (shelters & acknowledgements) and A6 (timeline & SITREP). Unit-tested. */

export type GeoTree = RouteRes<'geoTree'>;
type Named = { id: string; name: string; nameOr: string };

// ── A5: acknowledgement tracker ───────────────────────────────────────────────

export interface AckVillageRow { village: Named; entry: AckCoverageEntry }
export interface AckGpGroup { gp: Named; villages: AckVillageRow[]; acked: number; total: number }
export interface AckBlockGroup { block: Named; gps: AckGpGroup[]; acked: number; total: number }

/** A village counts as acknowledged as soon as anyone there confirmed (same rule as the dashboard KPI). */
export const isAcked = (e: AckCoverageEntry): boolean => e.status !== 'pending';

/**
 * Groups the alert's target villages Block → GP → Village using the staff user's area tree.
 * A target village with no coverage row yet is shown as "No response" (pending).
 * Villages that the alert does not target are left out.
 */
export function buildAckTree(tree: GeoTree, coverage: AckCoverageEntry[], targetVillageIds: readonly string[]): AckBlockGroup[] {
  const byVillage = new Map(coverage.map((c) => [c.villageId, c]));
  const targets = new Set(targetVillageIds);
  const blocks: AckBlockGroup[] = [];
  for (const d of tree) {
    for (const b of d.blocks) {
      const gps: AckGpGroup[] = [];
      for (const g of b.gps) {
        const villages: AckVillageRow[] = g.villages
          .filter((v) => targets.has(v.id))
          .map((v) => ({
            village: { id: v.id, name: v.name, nameOr: v.nameOr },
            entry: byVillage.get(v.id) ?? {
              villageId: v.id, villageName: v.name, villageNameOr: v.nameOr, status: 'pending',
              citizenCount: 0, volunteerConfirmed: false, acknowledgedAt: null,
            },
          }));
        if (villages.length === 0) continue;
        gps.push({ gp: { id: g.id, name: g.name, nameOr: g.nameOr }, villages, acked: villages.filter((r) => isAcked(r.entry)).length, total: villages.length });
      }
      if (gps.length === 0) continue;
      blocks.push({
        block: { id: b.id, name: b.name, nameOr: b.nameOr }, gps,
        acked: gps.reduce((n, g) => n + g.acked, 0), total: gps.reduce((n, g) => n + g.total, 0),
      });
    }
  }
  return blocks;
}

/** Keeps only villages with no response; drops empty groups and recounts. */
export function onlyPending(blocks: AckBlockGroup[]): AckBlockGroup[] {
  return blocks
    .map((b) => ({ ...b, gps: b.gps.map((g) => ({ ...g, villages: g.villages.filter((r) => !isAcked(r.entry)) })).filter((g) => g.villages.length > 0) }))
    .filter((b) => b.gps.length > 0);
}

/** Every village id in the user's area tree. */
export function villageIdsInTree(tree: GeoTree): Set<string> {
  const ids = new Set<string>();
  for (const d of tree) for (const b of d.blocks) for (const g of b.gps) for (const v of g.villages) ids.add(v.id);
  return ids;
}

// ── A5: shelter freshness ─────────────────────────────────────────────────────

export type Freshness = 'fresh' | 'stale' | 'never';

/** never = no verification at all (red row); stale = older than 2 h (amber row). */
export function shelterFreshness(lastVerifiedAt: number | null, now: number = Date.now()): Freshness {
  if (lastVerifiedAt === null) return 'never';
  return now - lastVerifiedAt > STALE_AFTER_MS ? 'stale' : 'fresh';
}

// ── A6: time windows ──────────────────────────────────────────────────────────

export const WINDOW_PRESETS = ['2h', '6h', '24h'] as const;
export type WindowPreset = (typeof WINDOW_PRESETS)[number];
const HOURS: Record<WindowPreset, number> = { '2h': 2, '6h': 6, '24h': 24 };

export function presetWindow(preset: WindowPreset, now: number = Date.now()): { from: number; to: number } {
  return { from: now - HOURS[preset] * 3_600_000, to: now };
}

/** The backend refuses SITREP windows longer than 7 days. */
export const MAX_SITREP_MS = 7 * 24 * 3_600_000;

export function validWindow(from: number, to: number, maxMs: number = MAX_SITREP_MS): 'ok' | 'invalid' | 'order' | 'tooLong' {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 'invalid';
  if (to <= from) return 'order';
  if (to - from > maxMs) return 'tooLong';
  return 'ok';
}

// ── A6: SITREP area choice ────────────────────────────────────────────────────

export interface AreaOption { id: string; type: JurisdictionType; name: string; nameOr: string; depth: number }

/** District → block → GP → village, flattened for a <select>, in tree order. */
export function areaOptions(tree: GeoTree): AreaOption[] {
  const out: AreaOption[] = [];
  for (const d of tree) {
    out.push({ id: d.id, type: 'district', name: d.name, nameOr: d.nameOr, depth: 0 });
    for (const b of d.blocks) {
      out.push({ id: b.id, type: 'block', name: b.name, nameOr: b.nameOr, depth: 1 });
      for (const g of b.gps) {
        out.push({ id: g.id, type: 'gp', name: g.name, nameOr: g.nameOr, depth: 2 });
        for (const v of g.villages) out.push({ id: v.id, type: 'village', name: v.name, nameOr: v.nameOr, depth: 3 });
      }
    }
  }
  return out;
}

/** The SitrepReq body for an area option. The area type always comes from where it sits in the tree. */
export function sitrepRequest(option: Pick<AreaOption, 'id' | 'type'>, from: number, to: number) {
  return { jurisdictionId: option.id, jurisdictionType: option.type, from, to };
}

// ── A6: timeline presentation ─────────────────────────────────────────────────

export const TIMELINE_ICON: Record<TimelineKind, IconName> = {
  'alert.published': 'megaphone',
  'alert.cancelled': 'x',
  ack: 'check',
  'sos.received': 'sos',
  'sos.verified': 'check',
  'sos.assigned': 'user',
  'sos.escalated': 'alert',
  'sos.resolved': 'check',
  'task.update': 'tasks',
  'shelter.update': 'shelter',
};

/** Entries about an SOS link to its triage page. */
export function timelineLink(entry: { entityType: string; entityId: string }): string | null {
  return entry.entityType === 'sos' || entry.entityType === 'sos_requests' ? `/control/sos/${entry.entityId}` : null;
}
