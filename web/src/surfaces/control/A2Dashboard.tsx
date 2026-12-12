import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { DashboardRes } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon, type IconName } from '../../components/Icon';
import { MapView } from '../../components/MapView';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, IconTile, Loading, SavedCopyNote } from '../../components/ui';
import { formatDateTime, formatTimeSec, relativeTime } from '../../lib/format';
import { pickName, useLang } from '../../lib/useLang';
import { useSession } from '../../state/session';
import { activityLabelKey } from './activityLabels';
import { SosQueue } from './SosQueue';
import { CardTitle } from './sosBits';
import { canTriage } from './triage';

const POLL_MS = 5000;

type KpiTone = 'teal' | 'red' | 'amber' | 'slate';

const ACCENT: Record<KpiTone, string> = { teal: 'bg-teal-600', red: 'bg-red-600', amber: 'bg-amber-500', slate: 'bg-slate-400' };

function Kpi({ icon, label, value, tone = 'teal', attention = false }: { icon: IconName; label: string; value: string; tone?: KpiTone; attention?: boolean }) {
  return (
    <div className={`relative flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-2xl border bg-white p-5 shadow-sm transition-shadow hover:shadow-md ${attention ? 'border-red-300 ring-1 ring-red-200' : 'border-slate-200'}`}>
      <span className={`absolute inset-x-0 top-0 h-1 ${ACCENT[tone]}`} aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm font-semibold leading-snug text-slate-600">{label}</p>
        <IconTile name={icon} tone={tone} />
      </div>
      <p className={`break-words text-3xl font-bold leading-none tracking-tight tabular-nums ${attention ? 'text-red-700' : 'text-slate-900'}`}>{value}</p>
    </div>
  );
}

function Kpis({ k }: { k: DashboardRes['kpis'] }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
      <Kpi icon="check" label={t('dashboard.kpi.ack')} value={t('dashboard.kpi.ackValue', { n: k.ackNum, d: k.ackDen, pct: Math.round(k.ackPct * 100) })} />
      <Kpi icon="sos" label={t('dashboard.kpi.sosOpen')} value={String(k.sosOpen)} tone={k.sosOpen > 0 ? 'red' : 'teal'} attention={k.sosOpen > 0} />
      <Kpi
        icon="clock"
        tone="slate"
        label={t('dashboard.kpi.assign')}
        value={k.assignMedianSec === null ? t('dashboard.kpi.none') : t('dashboard.kpi.assignValue', { n: Math.max(1, Math.round(k.assignMedianSec / 60)) })}
      />
      <Kpi icon="shelter" label={t('dashboard.kpi.sheltersVerified')} value={`${k.sheltersVerified2h} / ${k.sheltersTotal}`} />
      <Kpi icon="tasks" label={t('dashboard.kpi.resolved')} value={String(k.sosResolved)} />
    </div>
  );
}

/** A2 — DEOC dashboard: alert summary, KPIs, map, live SOS queue, unacknowledged villages, activity. */
export default function A2Dashboard() {
  const { t } = useTranslation();
  const lang = useLang();
  const staff = useSession((s) => s.staff);
  const jurisdictionId = staff?.jurisdiction.id ?? '';
  const dash = useApi((signal) => request('dashboard', { query: { jurisdictionId }, signal }), [jurisdictionId], {
    pollMs: POLL_MS,
    cacheKey: `dashboard:${jurisdictionId}`,
    enabled: !!jurisdictionId,
  });
  const d = dash.data;
  const now = Date.now();
  const navigate = useNavigate();
  const mapLabels = useMemo(() => ({
    shelterStatus: (st: string) => t(`status.shelter.${st}`),
    sosPriority: (pr: string) => t(`triage.priority.${pr}`),
    ack: (a: string) => t(`status.ack.${a}`),
  }), [t]);

  const updated = dash.fromCache && dash.error ? <SavedCopyNote at={dash.updatedAt} /> : dash.updatedAt && (
    <p className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">
      <span className="h-2 w-2 rounded-full bg-emerald-600 motion-safe:animate-pulse" aria-hidden="true" />
      {t('common.updated', { time: formatTimeSec(dash.updatedAt, lang) })}
    </p>
  );

  return (
    <div className="space-y-6">
      {/* Header band: who and where on the left, the active alert on the right (same height). */}
      <div className={`grid gap-4 ${d ? 'xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.6fr)]' : ''}`}>
        <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-teal-100/60 blur-2xl" />
          <div className="relative flex h-full flex-col justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-[1.75rem]">{t('screens.dashboard')}</h1>
              {staff && (
                <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
                  <Icon name="pin" className="h-4 w-4 text-teal-700" />
                  {`${t(`user.role.${staff.role}`)} · ${staff.jurisdiction.name}`}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2" aria-live="polite">
              {updated}
              {canTriage(staff?.role) && (
                <Link to="/control/sos/new" className={btn.secondary}><Icon name="phone" />{t('dashboard.phoneRequest')}</Link>
              )}
            </div>
          </div>
        </section>

        {d && (
          <section
            aria-labelledby="active-alert"
            className={`relative flex flex-wrap items-center gap-4 overflow-hidden rounded-2xl border p-5 shadow-sm sm:p-6 ${d.activeAlert ? 'border-red-200 bg-gradient-to-r from-red-50 via-white to-white' : 'border-slate-200 bg-white'}`}
          >
            {d.activeAlert && <span className="absolute inset-y-0 left-0 w-1.5 bg-red-600" aria-hidden="true" />}
            <span className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${d.activeAlert ? 'bg-red-600 text-white shadow-sm shadow-red-900/20' : 'bg-slate-100 text-slate-700'}`}>
              <Icon name="megaphone" className="h-6 w-6" />
            </span>
            <div className="min-w-[11rem] flex-1">
              <h2 id="active-alert" className={`text-xs font-bold uppercase tracking-[0.14em] ${d.activeAlert ? 'text-red-700' : 'text-slate-600'}`}>{t('dashboard.activeAlert')}</h2>
              {d.activeAlert ? (
                <>
                  <p className="mt-1 text-lg font-bold leading-snug text-slate-900 sm:text-xl">{lang === 'or' ? d.activeAlert.titleOr : d.activeAlert.title}</p>
                  <p className="mt-1 text-sm text-slate-700">
                    <span className="font-semibold text-red-700">{t(`severity.${d.activeAlert.severity}`)}</span>
                    {d.activeAlert.publishedAt !== null && ` · ${t('dashboard.published', { time: formatDateTime(d.activeAlert.publishedAt, lang) })}`}
                  </p>
                </>
              ) : (
                <p className="mt-1 font-semibold text-slate-900">{t('dashboard.noAlert')}</p>
              )}
            </div>
            {d.activeAlert ? (
              <div className="flex items-center gap-2">
                <StatusChip kind="alert" status={d.activeAlert.status} />
                <Link to={`/control/alerts/${d.activeAlert.id}`} className={`${btn.secondary} px-3`} aria-label={lang === 'or' ? d.activeAlert.titleOr : d.activeAlert.title}><Icon name="chevronRight" /></Link>
              </div>
            ) : (
              <Link to="/control/alerts/new" className={btn.primary}><Icon name="plus" />{t('dashboard.create')}</Link>
            )}
          </section>
        )}
      </div>

      {dash.loading && <Loading />}
      {dash.error && !d && <ErrorBox message={errorMessage(dash.error, t('common.offlineError'))} onRetry={dash.reload} />}

      {d && (
        <>
          <Kpis k={d.kpis} />

          {/* Situation: large map on the left, live SOS queue beside it. */}
          <div className="grid items-stretch gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
            <Card aria-labelledby="map-title" className="min-w-0 sm:p-6">
              <div className="mb-4"><CardTitle id="map-title" icon="pin">{t('map.title')}</CardTitle></div>
              <MapView
                villages={d.map.villages}
                shelters={d.map.shelters}
                sos={d.map.sos}
                onSosClick={(id) => navigate(`/control/sos/${id}`)}
                labels={mapLabels}
                heightClass="h-[320px] md:h-[440px] xl:h-[520px]"
              />
            </Card>
            <SosQueue items={d.queue} now={now} />
          </div>

          <div className="grid items-stretch gap-6 lg:grid-cols-2">
            <Card aria-labelledby="unack-title" className="flex min-w-0 flex-col sm:p-6">
              <CardTitle id="unack-title" icon="alert" tone={d.unacknowledged.length > 0 ? 'amber' : 'teal'}>{t('dashboard.unack.title')}</CardTitle>
              {/* Coverage from the same numbers as the KPI tile above. */}
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-700">{t('dashboard.kpi.ack')}</p>
                  <p className="text-lg font-bold tabular-nums text-slate-900">{t('dashboard.kpi.ackValue', { n: d.kpis.ackNum, d: d.kpis.ackDen, pct: Math.round(d.kpis.ackPct * 100) })}</p>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label={t('dashboard.kpi.ack')} aria-valuemin={0} aria-valuemax={d.kpis.ackDen} aria-valuenow={d.kpis.ackNum}>
                  <div className={`h-full rounded-full ${d.kpis.ackPct >= 1 ? 'bg-emerald-600' : d.kpis.ackPct >= 0.5 ? 'bg-teal-600' : 'bg-amber-500'}`} style={{ width: `${Math.round(d.kpis.ackPct * 100)}%` }} />
                </div>
              </div>
              {d.unacknowledged.length === 0 ? (
                <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-3 text-sm font-semibold text-emerald-800">
                  <Icon name="check" className="h-4 w-4" />{t('dashboard.unack.empty')}
                </p>
              ) : (
                <ul className="mt-4 space-y-2">
                  {d.unacknowledged.map((v) => (
                    <li key={v.villageId} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-slate-200 border-l-4 bg-white px-3 py-2.5 ${v.status === 'pending' ? 'border-l-red-500' : 'border-l-amber-500'}`}>
                      <Icon name="pin" className="h-4 w-4 shrink-0 text-slate-500" />
                      <span className="min-w-0 flex-1 font-semibold text-slate-900">{pickName(lang, { name: v.villageName, nameOr: v.villageNameOr })}</span>
                      <span className="text-xs font-semibold text-slate-600">{t('dashboard.unack.citizens', { n: v.citizenCount })}</span>
                      <StatusChip kind="ack" status={v.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card aria-labelledby="activity-title" className="flex min-w-0 flex-col sm:p-6">
              <CardTitle id="activity-title" icon="clock">{t('dashboard.activity.title')}</CardTitle>
              {d.activity.length === 0 ? (
                <p className="mt-4 text-sm text-slate-600">{t('dashboard.activity.empty')}</p>
              ) : (
                <div className="mt-4 max-h-[22rem] overflow-y-auto rounded-lg pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600" tabIndex={0} role="region" aria-labelledby="activity-title">
                <ol className="relative space-y-2 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-slate-200">
                  {[...d.activity].sort((a, b) => b.createdAt - a.createdAt).map((a) => (
                    <li key={a.id} className="relative flex gap-3 text-sm">
                      <span className="relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full border-2 border-white bg-teal-600 ring-1 ring-teal-200" aria-hidden="true" />
                      <span className="min-w-0 flex-1 text-slate-700">
                        <span className="font-semibold text-slate-900">{a.actorName}</span> · {t(activityLabelKey(a.action))}
                        <span className="block text-xs text-slate-600">{relativeTime(a.createdAt, now, lang)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
