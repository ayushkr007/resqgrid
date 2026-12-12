import { OPEN_SOS_STATUSES, STALE_AFTER_MS, computeShelterStatus, type DashboardRes } from '@resqgrid/contracts';
import type { AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { ALERT_SELECT, SOS_SELECT, mapSos, maskPhone, type AlertRow, type ShelterRow, type SosRow } from '../../db/mappers';
import { villageIdsIn } from '../../services/jurisdiction';
import { alertDto } from '../alerts/alerts.service';
import { areaForStaff, coverageFor } from '../acknowledgements/ack.service';

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * The DEOC dashboard (A2) in one response. Every number comes from the database here, never
 * from the browser. The body depends only on data, so an unchanged poll gets 304.
 */
export function getDashboard(ctx: AppContext, actor: StaffActor, jurisdictionId: string): DashboardRes {
  const { db } = ctx;
  const area = areaForStaff(db, actor, jurisdictionId);
  const villageIds = villageIdsIn(db, area);
  const now = Date.now();
  const inList = villageIds.map(() => '?').join(',') || "''";

  const villages = db.prepare(`SELECT id, name, lat, lng FROM villages WHERE id IN (${inList}) ORDER BY name`)
    .all(...villageIds) as { id: string; name: string; lat: number; lng: number }[];
  const villageById = new Map(villages.map((v) => [v.id, v]));

  // Active alert and acknowledgement coverage
  const alertRow = db.prepare(`${ALERT_SELECT}
    WHERE a.status = 'published' AND a.expires_at > ?
      AND a.id IN (SELECT alert_id FROM alert_targets WHERE village_id IN (${inList}))
    ORDER BY a.published_at DESC, a.id LIMIT 1`).get(now, ...villageIds) as AlertRow | undefined;
  const coverage = alertRow ? coverageFor(db, alertRow.id, villageIds) : [];
  const coverageById = new Map(coverage.map((c) => [c.villageId, c]));
  const ackNum = coverage.filter((c) => c.status !== 'pending').length;
  const ackDen = coverage.length;

  // SOS
  const sosRows = db.prepare(`${SOS_SELECT} WHERE s.village_id IN (${inList}) ORDER BY s.received_at DESC, s.id`)
    .all(...villageIds) as SosRow[];
  const open = sosRows.filter((s) => OPEN_SOS_STATUSES.includes(s.status));
  const assignSeconds = sosRows.filter((s) => s.assigned_at !== null).map((s) => (s.assigned_at! - s.received_at) / 1000);

  // Shelters
  const shelters = db.prepare(`SELECT * FROM shelters WHERE village_id IN (${inList}) ORDER BY name`).all(...villageIds) as ShelterRow[];
  const verified2h = shelters.filter((s) => s.last_verified_at !== null && now - s.last_verified_at <= STALE_AFTER_MS).length;

  // Recent activity on things in this area
  const activity = db.prepare(`
    SELECT l.id, l.actor_kind, l.action, l.entity_type, l.entity_id, l.created_at, u.name AS user_name, c.phone AS citizen_phone
    FROM audit_log l
    LEFT JOIN users u ON u.id = l.actor_user_id
    LEFT JOIN citizens c ON c.id = l.actor_citizen_id
    WHERE (l.entity_type = 'alert' AND l.entity_id IN (SELECT alert_id FROM alert_targets WHERE village_id IN (${inList})))
       OR (l.entity_type = 'ack' AND l.entity_id IN (SELECT id FROM acknowledgements WHERE village_id IN (${inList})))
       OR (l.entity_type = 'sos' AND l.entity_id IN (SELECT id FROM sos_requests WHERE village_id IN (${inList})))
       OR (l.entity_type = 'task' AND l.entity_id IN (SELECT id FROM tasks WHERE village_id IN (${inList})))
       OR (l.entity_type = 'shelter' AND l.entity_id IN (SELECT id FROM shelters WHERE village_id IN (${inList})))
    ORDER BY l.created_at DESC, l.id LIMIT 20`)
    .all(...villageIds, ...villageIds, ...villageIds, ...villageIds, ...villageIds) as {
      id: string; actor_kind: string; action: string; entity_type: string; entity_id: string; created_at: number;
      user_name: string | null; citizen_phone: string | null;
    }[];

  const actorName = (a: (typeof activity)[number]) =>
    a.actor_kind === 'staff' ? (a.user_name ?? 'Staff')
      : a.actor_kind === 'citizen' ? `Citizen ${a.citizen_phone ? maskPhone(a.citizen_phone) : ''}`.trim()
        : a.actor_kind === 'guest' ? 'Guest (no verified number)'
          : 'System';

  let activeAlert: DashboardRes['activeAlert'] = null;
  if (alertRow) {
    const { guidance: _omit, ...rest } = alertDto(db, alertRow);
    activeAlert = rest;
  }

  return {
    activeAlert,
    kpis: {
      ackPct: ackDen === 0 ? 0 : ackNum / ackDen,
      ackNum,
      ackDen,
      sosOpen: open.length,
      assignMedianSec: median(assignSeconds),
      sheltersVerified2h: verified2h,
      sheltersTotal: shelters.length,
      sosResolved: sosRows.filter((s) => s.status === 'resolved').length,
    },
    map: {
      villages: villages.map((v) => ({ id: v.id, lat: v.lat, lng: v.lng, label: v.name, ack: coverageById.get(v.id)?.status ?? 'pending' })),
      shelters: shelters.map((s) => ({
        id: s.id, lat: s.lat, lng: s.lng, label: s.name,
        status: computeShelterStatus({ occupancy: s.occupancy, capacity: s.capacity, lastVerifiedAt: s.last_verified_at }, now),
      })),
      sos: open.map((s) => {
        const v = villageById.get(s.village_id);
        return {
          id: s.id,
          lat: s.lat ?? v?.lat ?? 0,
          lng: s.lng ?? v?.lng ?? 0,
          label: `${s.type} · ${s.people_count}`,
          priority: s.priority,
          status: s.status,
        };
      }),
    },
    queue: open.slice(0, 20).map((s) => mapSos(s)),
    unacknowledged: coverage.filter((c) => c.status === 'pending'),
    activity: activity.map((a) => ({
      id: a.id, actorName: actorName(a), action: a.action, entityType: a.entity_type, entityId: a.entity_id, createdAt: a.created_at,
    })),
  };
}
