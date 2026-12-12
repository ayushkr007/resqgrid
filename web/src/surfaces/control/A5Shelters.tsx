import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { ShelterDTO } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, Loading, PageHeader, SavedCopyNote } from '../../components/ui';
import { formatTime, relativeTime } from '../../lib/format';
import { pickName, useLang } from '../../lib/useLang';
import { useSession } from '../../state/session';
import { nudgeOutstanding } from '../../lib/nudge';
import { CardTitle } from './sosBits';
import { buildAckTree, onlyPending, shelterFreshness, villageIdsInTree, type GeoTree } from './reports';

const SUPPLY_KEYS = ['food', 'water', 'med', 'power', 'toilets'] as const;
const ROW_TONE = {
  fresh: 'bg-white hover:bg-slate-50',
  stale: 'bg-amber-50',
  never: 'bg-red-50',
} as const;
/** Coloured left edge on the first cell, so stale rows stand out even when scrolled. */
const ROW_EDGE = { fresh: '', stale: 'shadow-[inset_4px_0_0_#F59E0B]', never: 'shadow-[inset_4px_0_0_#DC2626]' } as const;

function CapacityBar({ occupancy, capacity }: { occupancy: number; capacity: number }) {
  const pct = capacity > 0 ? Math.min(100, Math.round((occupancy / capacity) * 100)) : 0;
  const tone = pct >= 100 ? 'bg-red-600' : pct >= 75 ? 'bg-amber-500' : 'bg-emerald-600';
  return (
    <div className="min-w-[8rem]">
      <p className="text-sm font-semibold tabular-nums text-slate-900">{occupancy} / {capacity}</p>
      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200" role="presentation">
        <div className={`h-2 rounded-full transition-[width] ${tone}`} style={{ width: `${pct}%` }} />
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
    <tr className={`border-t border-slate-200 align-top transition-colors ${ROW_TONE[fresh]}`}>
      <td className={`px-3 py-3 ${ROW_EDGE[fresh]}`}>
        <p className="flex items-start gap-2 font-semibold leading-snug text-slate-900">
          <Icon name="shelter" className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />{pickName(lang, s)}
        </p>
        <p className="pl-6 text-xs text-slate-600">{villageName}</p>
      </td>
      <td className="px-3 py-3"><CapacityBar occupancy={s.occupancy} capacity={s.capacity} /></td>
      <td className="px-3 py-3"><StatusChip kind="shelter" status={s.status} /></td>
      <td className="px-3 py-3 text-sm">
        {s.supplies === null ? (
          <span className="text-slate-600">{t('sheltersAdmin.noReport')}</span>
        ) : short.length === 0 ? (
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-800"><Icon name="check" className="h-4 w-4" />{t('sheltersAdmin.suppliesOk')}</span>
        ) : (
          <ul className="flex flex-col items-start gap-1">
            {short.map((k) => (
              <li key={k} className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${s.supplies![k] === 'out' ? 'bg-red-50 text-red-700 ring-red-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}`}>
                {t(`sheltersAdmin.supply.${k}`)}: {t(`sheltersAdmin.level.${s.supplies![k]}`)}
              </li>
            ))}
          </ul>
        )}
      </td>
      <td className="px-3 py-3 text-sm">
        {s.openNeeds.length === 0 ? <span className="text-slate-600">—</span> : (
          <ul className="space-y-0.5 text-slate-900">{s.openNeeds.map((n) => <li key={n.id}>{n.item} × {n.quantity}</li>)}</ul>
        )}
      </td>
      <td className="px-3 py-3 text-sm">
        <p className={`inline-flex items-center gap-1 font-semibold ${fresh === 'never' ? 'text-red-700' : fresh === 'stale' ? 'text-amber-800' : 'text-slate-900'}`}>
          <Icon name={fresh === 'fresh' ? 'check' : 'clock'} className="h-3.5 w-3.5 shrink-0" />
          {s.lastVerifiedAt === null ? t('sheltersAdmin.neverVerified') : relativeTime(s.lastVerifiedAt, now, lang)}
        </p>
        {fresh === 'stale' && <p className="mt-1 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{t('status.shelter.stale')}</p>}
      </td>
      <td className="px-3 py-3 text-sm text-slate-900">{s.managerName ?? <span className="text-slate-600">{t('sheltersAdmin.noManager')}</span>}</td>
      <td className="px-3 py-3">
        <button type="button" onClick={ask} disabled={nudge.state === 'busy'} className={`${btn.secondary} whitespace-nowrap px-4 text-sm`}>
          <Icon name="megaphone" className="h-4 w-4" />{t('sheltersAdmin.ask')}
        </button>
        {outstanding && s.lastNudgedAt !== null && (
          <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-800 ring-1 ring-inset ring-orange-200">
            <Icon name="clock" className="h-3.5 w-3.5" />{t('sheltersAdmin.requested', { time: formatTime(s.lastNudgedAt, lang) })}
          </p>
        )}
        {nudge.state === 'sent' && <p role="status" className="mt-1 max-w-[16rem] text-xs font-semibold text-emerald-800">{nudge.msg}</p>}
        {nudge.state === 'notSent' && <p role="status" className="mt-1 max-w-[14rem] text-xs text-slate-600">{t('sheltersAdmin.notSent')}</p>}
        {nudge.state === 'error' && <p role="alert" className="mt-1 max-w-[16rem] text-xs font-semibold text-red-700">{nudge.msg}</p>}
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
      <CardTitle id="shelters-title" icon="shelter" aside={shelters.fromCache && shelters.error && <SavedCopyNote at={shelters.updatedAt} />}>
        {t('sheltersAdmin.sheltersTitle')}
      </CardTitle>
      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
        <span className="inline-flex gap-1" aria-hidden="true">
          <span className="h-3 w-3 rounded-sm bg-amber-500" />
          <span className="h-3 w-3 rounded-sm bg-red-600" />
        </span>
        {t('sheltersAdmin.legend')}
      </p>
      {shelters.loading && <Loading />}
      {shelters.error && !shelters.data && <ErrorBox message={errorMessage(shelters.error, t('common.offlineError'))} onRetry={shelters.reload} />}
      {shelters.data && rows.length === 0 && <p className="mt-3 text-sm text-slate-600">{t('sheltersAdmin.noShelters')}</p>}
      {rows.length > 0 && <p className="mt-2 text-xs font-semibold text-slate-600 lg:hidden">{t('sheltersAdmin.scrollHint')}</p>}
      {rows.length > 0 && (
        <div className="mt-4 max-h-[32rem] overflow-auto rounded-xl border border-slate-200" role="region" aria-labelledby="shelters-title" tabIndex={0}>
          <table className="w-full min-w-[56rem] border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-600 shadow-[inset_0_-1px_0_#E2E8F0]">
              <tr>
                <th scope="col" className="px-3 py-3">{t('sheltersAdmin.col.shelter')}</th>
                <th scope="col" className="px-3 py-3">{t('sheltersAdmin.col.occupancy')}</th>
                <th scope="col" className="px-3 py-3">{t('sheltersAdmin.col.status')}</th>
                <th scope="col" className="px-3 py-3">{t('sheltersAdmin.col.supplies')}</th>
                <th scope="col" className="px-3 py-3">{t('sheltersAdmin.col.needs')}</th>
                <th scope="col" className="px-3 py-3">{t('sheltersAdmin.col.verified')}</th>
                <th scope="col" className="px-3 py-3">{t('sheltersAdmin.col.manager')}</th>
                <th scope="col" className="px-3 py-3"><span className="sr-only">{t('sheltersAdmin.ask')}</span></th>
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
      <CardTitle
        id="ack-title"
        icon="check"
        aside={alert && (
          <label className="inline-flex min-h-touch cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50 has-[:checked]:text-teal-800">
            <input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} className="h-5 w-5 accent-teal-700" />
            {t('sheltersAdmin.onlyPending')}
          </label>
        )}
      >
        {t('sheltersAdmin.ackTitle')}
      </CardTitle>
      {dash.loading && <Loading />}
      {dash.error && !dash.data && <ErrorBox message={errorMessage(dash.error, t('common.offlineError'))} onRetry={dash.reload} />}
      {dash.data && !alert && (
        <p className="mt-3 text-sm text-slate-600">
          {t('dashboard.noAlert')} <Link to="/control/alerts/new" className="font-semibold text-teal-700 underline underline-offset-2 hover:text-teal-800">{t('dashboard.create')}</Link>
        </p>
      )}
      {alert && (
        <p className="mt-3 flex items-start gap-2 text-sm text-slate-600"><Icon name="megaphone" className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />{t('sheltersAdmin.forAlert', { title: lang === 'or' ? alert.titleOr : alert.title })}</p>
      )}
      {alert && cov.loading && <Loading />}
      {alert && cov.error && !cov.data && <ErrorBox message={errorMessage(cov.error, t('common.offlineError'))} onRetry={cov.reload} />}
      {alert && cov.data && groups.length === 0 && (
        <p className="mt-3 text-sm text-slate-600">{pendingOnly ? t('dashboard.unack.empty') : t('sheltersAdmin.noTargets')}</p>
      )}
      <div className="mt-4 space-y-4">
        {groups.map((b) => (
          <section key={b.block.id} aria-label={pickName(lang, b.block)} className="overflow-hidden rounded-xl border border-slate-200">
            <header className="bg-slate-50 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900">{t('sheltersAdmin.block')}: {pickName(lang, b.block)}</h3>
                <span className="text-sm font-semibold text-slate-700">{t('sheltersAdmin.xOfY', { x: b.acked, y: b.total })}</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200" role="presentation">
                <div className="h-1.5 rounded-full bg-teal-600" style={{ width: `${b.total > 0 ? Math.round((b.acked / b.total) * 100) : 0}%` }} />
              </div>
            </header>
            {b.gps.map((g) => (
              <div key={g.gp.id} className="border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-1 pt-3">
                  <h4 className="text-xs font-bold uppercase tracking-[0.12em] text-teal-700">{pickName(lang, g.gp)}</h4>
                  <span className="text-xs font-semibold text-slate-600">{t('sheltersAdmin.xOfY', { x: g.acked, y: g.total })}</span>
                </div>
                <ul className="divide-y divide-slate-100">
                  {g.villages.map(({ village, entry }) => (
                    <li key={village.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-1.5 transition-colors hover:bg-slate-50">
                      <Link to={`/control/village/${village.id}`} className="inline-flex min-h-touch min-w-[9rem] flex-1 items-center gap-2 rounded-md font-semibold text-slate-900 underline-offset-2 hover:text-teal-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"><Icon name="pin" className="h-4 w-4 shrink-0 text-slate-500" />{pickName(lang, village)}</Link>
                      <StatusChip kind="ack" status={entry.status} />
                      <span className="text-sm text-slate-700">{t('dashboard.unack.citizens', { n: entry.citizenCount })}</span>
                      <span className={`inline-flex items-center gap-1 text-sm ${entry.volunteerConfirmed ? 'font-semibold text-emerald-800' : 'text-slate-600'}`}>{entry.volunteerConfirmed && <Icon name="check" className="h-3.5 w-3.5" />}{entry.volunteerConfirmed ? t('sheltersAdmin.volYes') : t('sheltersAdmin.volNo')}</span>
                      <span className="text-sm tabular-nums text-slate-600">{entry.acknowledgedAt === null ? '—' : formatTime(entry.acknowledgedAt, lang)}</span>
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
    <div className="space-y-6">
      <PageHeader title={t('screens.sheltersAdmin')} subtitle={staff ? `${t(`user.role.${staff.role}`)} · ${staff.jurisdiction.name}` : ''} />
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
