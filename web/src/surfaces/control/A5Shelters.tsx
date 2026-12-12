import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { ShelterDTO } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, Loading, SavedCopyNote } from '../../components/ui';
import { formatTime, relativeTime } from '../../lib/format';
import { pickName, useLang } from '../../lib/useLang';
import { useSession } from '../../state/session';
import { nudgeOutstanding } from '../../lib/nudge';
import { buildAckTree, onlyPending, shelterFreshness, villageIdsInTree, type GeoTree } from './reports';

const SUPPLY_KEYS = ['food', 'water', 'med', 'power', 'toilets'] as const;
const ROW_TONE = { fresh: '', stale: 'bg-[#FFF6E0]', never: 'bg-[#FDECEC]' } as const;

function CapacityBar({ occupancy, capacity }: { occupancy: number; capacity: number }) {
  const pct = capacity > 0 ? Math.min(100, Math.round((occupancy / capacity) * 100)) : 0;
  const tone = pct >= 100 ? 'bg-red' : pct >= 75 ? 'bg-amber' : 'bg-green';
  return (
    <div className="min-w-[7rem]">
      <p className="text-sm font-semibold tabular-nums">{occupancy} / {capacity}</p>
      <div className="mt-1 h-2 w-full rounded-full bg-line" role="presentation">
        <div className={`h-2 rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function ShelterRow({ s, villageName, now, onNudged }: { s: ShelterDTO; villageName: string; now: number; onNudged: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const fresh = shelterFreshness(s.lastVerifiedAt, now);
  const [nudge, setNudge] = useState<{ state: 'idle' | 'busy' | 'sent' | 'notSent' | 'error'; msg?: string }>({ state: 'idle' });
  const short = s.supplies ? SUPPLY_KEYS.filter((k) => s.supplies![k] !== 'ok') : [];

  const outstanding = nudgeOutstanding(s);
  const ask = async () => {
    setNudge({ state: 'busy' });
    try {
      const r = await request('nudgeShelter', { params: { id: s.id } });
      setNudge(r.sent
        ? { state: 'sent', msg: t('sheltersAdmin.sent', { name: s.managerName ?? t('sheltersAdmin.manager'), time: formatTime(Date.now(), lang) }) }
        : { state: 'notSent' });
      if (r.sent) onNudged();
    } catch (e) {
      setNudge({ state: 'error', msg: errorMessage(e, t('common.offlineError')) });
    }
  };

  return (
    <tr className={`border-t border-line align-top ${ROW_TONE[fresh]}`}>
      <td className="px-3 py-3">
        <p className="font-semibold leading-snug">{pickName(lang, s)}</p>
        <p className="text-xs text-muted">{villageName}</p>
      </td>
      <td className="px-3 py-3"><CapacityBar occupancy={s.occupancy} capacity={s.capacity} /></td>
      <td className="px-3 py-3"><StatusChip kind="shelter" status={s.status} /></td>
      <td className="px-3 py-3 text-sm">
        {s.supplies === null ? (
          <span className="text-muted">{t('sheltersAdmin.noReport')}</span>
        ) : short.length === 0 ? (
          <span className="inline-flex items-center gap-1 text-[#14652F]"><Icon name="check" className="h-4 w-4" />{t('sheltersAdmin.suppliesOk')}</span>
        ) : (
          <ul className="space-y-0.5">
            {short.map((k) => (
              <li key={k} className={`font-semibold ${s.supplies![k] === 'out' ? 'text-[#9B1C1C]' : 'text-[#7A4F00]'}`}>
                {t(`sheltersAdmin.supply.${k}`)}: {t(`sheltersAdmin.level.${s.supplies![k]}`)}
              </li>
            ))}
          </ul>
        )}
      </td>
      <td className="px-3 py-3 text-sm">
        {s.openNeeds.length === 0 ? <span className="text-muted">—</span> : (
          <ul className="space-y-0.5">{s.openNeeds.map((n) => <li key={n.id}>{n.item} × {n.quantity}</li>)}</ul>
        )}
      </td>
      <td className="px-3 py-3 text-sm">
        <p className={`font-semibold ${fresh === 'never' ? 'text-[#9B1C1C]' : fresh === 'stale' ? 'text-[#7A4F00]' : ''}`}>
          {s.lastVerifiedAt === null ? t('sheltersAdmin.neverVerified') : relativeTime(s.lastVerifiedAt, now, lang)}
        </p>
        {fresh === 'stale' && <p className="text-xs text-[#7A4F00]">{t('status.shelter.stale')}</p>}
      </td>
      <td className="px-3 py-3 text-sm">{s.managerName ?? <span className="text-muted">{t('sheltersAdmin.noManager')}</span>}</td>
      <td className="px-3 py-3">
        <button type="button" onClick={ask} disabled={nudge.state === 'busy'} className={`${btn.secondary} whitespace-nowrap text-sm`}>
          <Icon name="megaphone" className="h-4 w-4" />{t('sheltersAdmin.ask')}
        </button>
        {outstanding && s.lastNudgedAt !== null && (
          <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#FDEBD3] px-2 py-0.5 text-xs font-semibold text-[#8A3B05]">
            <Icon name="clock" className="h-3.5 w-3.5" />{t('sheltersAdmin.requested', { time: formatTime(s.lastNudgedAt, lang) })}
          </p>
        )}
        {nudge.state === 'sent' && <p role="status" className="mt-1 max-w-[16rem] text-xs font-semibold text-[#14652F]">{nudge.msg}</p>}
        {nudge.state === 'notSent' && <p role="status" className="mt-1 max-w-[14rem] text-xs text-muted">{t('sheltersAdmin.notSent')}</p>}
        {nudge.state === 'error' && <p role="alert" className="mt-1 max-w-[16rem] text-xs font-semibold text-[#9B1C1C]">{nudge.msg}</p>}
      </td>
    </tr>
  );
}

function SheltersTable({ tree }: { tree: GeoTree }) {
  const { t } = useTranslation();
  const lang = useLang();
  const shelters = useApi((signal) => request('listShelters', { query: {}, signal }), [], { cacheKey: 'admin:shelters', pollMs: 15_000 });
  const villages = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of tree) for (const b of d.blocks) for (const g of b.gps) for (const v of g.villages) m.set(v.id, pickName(lang, v));
    return m;
  }, [tree, lang]);
  const inArea = useMemo(() => villageIdsInTree(tree), [tree]);
  const rows = (shelters.data ?? []).filter((s) => inArea.has(s.villageId));
  const now = Date.now();

  return (
    <Card aria-labelledby="shelters-title" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="shelters-title" className="text-lg font-bold">{t('sheltersAdmin.sheltersTitle')}</h2>
        {shelters.fromCache && shelters.error && <SavedCopyNote at={shelters.updatedAt} />}
      </div>
      <p className="mt-1 text-sm text-muted">{t('sheltersAdmin.legend')}</p>
      {shelters.loading && <Loading />}
      {shelters.error && !shelters.data && <ErrorBox message={errorMessage(shelters.error, t('common.offlineError'))} onRetry={shelters.reload} />}
      {shelters.data && rows.length === 0 && <p className="mt-3 text-sm text-muted">{t('sheltersAdmin.noShelters')}</p>}
      {rows.length > 0 && <p className="mt-2 text-xs font-semibold text-muted lg:hidden">{t('sheltersAdmin.scrollHint')}</p>}
      {rows.length > 0 && (
        <div className="mt-3 max-h-[32rem] overflow-auto rounded-xl border border-line">
          <table className="w-full min-w-[60rem] border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-bg text-xs font-bold uppercase tracking-wide text-muted">
              <tr>
                <th scope="col" className="px-3 py-2">{t('sheltersAdmin.col.shelter')}</th>
                <th scope="col" className="px-3 py-2">{t('sheltersAdmin.col.occupancy')}</th>
                <th scope="col" className="px-3 py-2">{t('sheltersAdmin.col.status')}</th>
                <th scope="col" className="px-3 py-2">{t('sheltersAdmin.col.supplies')}</th>
                <th scope="col" className="px-3 py-2">{t('sheltersAdmin.col.needs')}</th>
                <th scope="col" className="px-3 py-2">{t('sheltersAdmin.col.verified')}</th>
                <th scope="col" className="px-3 py-2">{t('sheltersAdmin.col.manager')}</th>
                <th scope="col" className="px-3 py-2"><span className="sr-only">{t('sheltersAdmin.ask')}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => <ShelterRow key={s.id} s={s} villageName={villages.get(s.villageId) ?? s.villageId} now={now} onNudged={shelters.reload} />)}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function AckTracker({ tree, jurisdictionId }: { tree: GeoTree; jurisdictionId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const [pendingOnly, setPendingOnly] = useState(false);
  const dash = useApi((signal) => request('dashboard', { query: { jurisdictionId }, signal }), [jurisdictionId], {
    cacheKey: `dashboard:${jurisdictionId}`, enabled: !!jurisdictionId,
  });
  const alert = dash.data?.activeAlert ?? null;
  const cov = useApi((signal) => request('ackCoverage', { query: { alertId: alert!.id, jurisdictionId }, signal }), [alert?.id, jurisdictionId], {
    enabled: !!alert, pollMs: 10_000, cacheKey: alert ? `ack:${alert.id}` : undefined,
  });

  const groups = useMemo(() => {
    if (!alert || !cov.data) return [];
    const all = buildAckTree(tree, cov.data, alert.targetVillageIds);
    return pendingOnly ? onlyPending(all) : all;
  }, [tree, cov.data, alert, pendingOnly]);

  return (
    <Card aria-labelledby="ack-title" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ack-title" className="text-lg font-bold">{t('sheltersAdmin.ackTitle')}</h2>
        {alert && (
          <label className="inline-flex min-h-touch cursor-pointer items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} className="h-5 w-5" />
            {t('sheltersAdmin.onlyPending')}
          </label>
        )}
      </div>
      {dash.loading && <Loading />}
      {dash.error && !dash.data && <ErrorBox message={errorMessage(dash.error, t('common.offlineError'))} onRetry={dash.reload} />}
      {dash.data && !alert && (
        <p className="mt-2 text-sm text-muted">
          {t('dashboard.noAlert')} <Link to="/control/alerts/new" className="font-semibold text-blue underline">{t('dashboard.create')}</Link>
        </p>
      )}
      {alert && (
        <p className="mt-1 text-sm text-muted">{t('sheltersAdmin.forAlert', { title: lang === 'or' ? alert.titleOr : alert.title })}</p>
      )}
      {alert && cov.loading && <Loading />}
      {alert && cov.error && !cov.data && <ErrorBox message={errorMessage(cov.error, t('common.offlineError'))} onRetry={cov.reload} />}
      {alert && cov.data && groups.length === 0 && (
        <p className="mt-3 text-sm text-muted">{pendingOnly ? t('dashboard.unack.empty') : t('sheltersAdmin.noTargets')}</p>
      )}
      <div className="mt-3 space-y-4">
        {groups.map((b) => (
          <section key={b.block.id} aria-label={pickName(lang, b.block)} className="rounded-xl border border-line">
            <header className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl bg-bg px-3 py-2">
              <h3 className="font-bold">{t('sheltersAdmin.block')}: {pickName(lang, b.block)}</h3>
              <span className="text-sm font-semibold">{t('sheltersAdmin.xOfY', { x: b.acked, y: b.total })}</span>
            </header>
            {b.gps.map((g) => (
              <div key={g.gp.id} className="border-t border-line">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <h4 className="text-sm font-bold text-muted">{pickName(lang, g.gp)}</h4>
                  <span className="text-xs font-semibold text-muted">{t('sheltersAdmin.xOfY', { x: g.acked, y: g.total })}</span>
                </div>
                <ul className="divide-y divide-line">
                  {g.villages.map(({ village, entry }) => (
                    <li key={village.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5">
                      <Link to={`/control/village/${village.id}`} className="inline-flex min-h-touch min-w-[9rem] flex-1 items-center font-semibold underline-offset-2 hover:underline">{pickName(lang, village)}</Link>
                      <StatusChip kind="ack" status={entry.status} />
                      <span className="text-sm">{t('dashboard.unack.citizens', { n: entry.citizenCount })}</span>
                      <span className="text-sm">{entry.volunteerConfirmed ? t('sheltersAdmin.volYes') : t('sheltersAdmin.volNo')}</span>
                      <span className="text-sm text-muted">{entry.acknowledgedAt === null ? '—' : formatTime(entry.acknowledgedAt, lang)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </Card>
  );
}

/** A5 — shelters table and acknowledgement tracker for the active alert. */
export default function A5Shelters() {
  const { t } = useTranslation();
  const staff = useSession((s) => s.staff);
  const jurisdictionId = staff?.jurisdiction.id ?? '';
  const tree = useApi((signal) => request('geoTree', { signal }), [jurisdictionId], { cacheKey: `geoTree:${jurisdictionId}` });

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">{t('screens.sheltersAdmin')}</h1>
        <p className="text-sm text-muted">{staff ? `${t(`user.role.${staff.role}`)} · ${staff.jurisdiction.name}` : ''}</p>
      </header>
      {tree.loading && <Loading />}
      {tree.error && !tree.data && <ErrorBox message={errorMessage(tree.error, t('common.offlineError'))} onRetry={tree.reload} />}
      {tree.data && (
        <>
          <SheltersTable tree={tree.data} />
          <AckTracker tree={tree.data} jurisdictionId={jurisdictionId} />
        </>
      )}
    </div>
  );
}
