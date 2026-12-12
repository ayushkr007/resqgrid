import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { DashboardRes } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon, type IconName } from '../../components/Icon';
import { MapView } from '../../components/MapView';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, Loading, SavedCopyNote } from '../../components/ui';
import { formatDateTime, formatTimeSec, relativeTime } from '../../lib/format';
import { pickName, useLang } from '../../lib/useLang';
import { useSession } from '../../state/session';
import { activityLabelKey } from './activityLabels';
import { SosQueue } from './SosQueue';
import { canTriage } from './triage';

const POLL_MS = 5000;

function Kpi({ icon, label, value, tone = 'default' }: { icon: IconName; label: string; value: string; tone?: 'default' | 'attention' }) {
  return (
    <div className={`rounded-2xl border bg-white p-4 ${tone === 'attention' ? 'border-red' : 'border-line'}`}>
      <p className="flex items-center gap-2 text-sm font-semibold text-muted">
        <Icon name={icon} className="h-4 w-4 shrink-0" />
        <span>{label}</span>
      </p>
      <p className={`mt-2 text-3xl font-bold tabular-nums ${tone === 'attention' ? 'text-red' : ''}`}>{value}</p>
    </div>
  );
}

function Kpis({ k }: { k: DashboardRes['kpis'] }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
      <Kpi icon="check" label={t('dashboard.kpi.ack')} value={t('dashboard.kpi.ackValue', { n: k.ackNum, d: k.ackDen, pct: Math.round(k.ackPct * 100) })} />
      <Kpi icon="sos" label={t('dashboard.kpi.sosOpen')} value={String(k.sosOpen)} tone={k.sosOpen > 0 ? 'attention' : 'default'} />
      <Kpi
        icon="clock"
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

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">{t('screens.dashboard')}</h1>
          <p className="text-sm text-muted">{staff ? `${t(`user.role.${staff.role}`)} · ${staff.jurisdiction.name}` : ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2" aria-live="polite">
          {canTriage(staff?.role) && (
            <Link to="/control/sos/new" className={btn.secondary}><Icon name="phone" />{t('dashboard.phoneRequest')}</Link>
          )}
          {dash.fromCache && dash.error ? <SavedCopyNote at={dash.updatedAt} /> : dash.updatedAt && (
            <p className="text-xs font-semibold text-muted">{t('common.updated', { time: formatTimeSec(dash.updatedAt, lang) })}</p>
          )}
        </div>
      </header>

      {dash.loading && <Loading />}
      {dash.error && !d && <ErrorBox message={errorMessage(dash.error, t('common.offlineError'))} onRetry={dash.reload} />}

      {d && (
        <>
          <section aria-labelledby="active-alert" className={`flex flex-wrap items-center gap-3 rounded-2xl border p-4 ${d.activeAlert ? 'border-red bg-[#FFF5F5]' : 'border-line bg-white'}`}>
            <Icon name="megaphone" className={`h-6 w-6 shrink-0 ${d.activeAlert ? 'text-red' : 'text-muted'}`} />
            <div className="min-w-[11rem] flex-1">
              <h2 id="active-alert" className="text-xs font-bold uppercase tracking-wide text-muted">{t('dashboard.activeAlert')}</h2>
              {d.activeAlert ? (
                <>
                  <p className="font-bold leading-snug">{lang === 'or' ? d.activeAlert.titleOr : d.activeAlert.title}</p>
                  <p className="text-sm text-muted">
                    {t(`severity.${d.activeAlert.severity}`)}
                    {d.activeAlert.publishedAt !== null && ` · ${t('dashboard.published', { time: formatDateTime(d.activeAlert.publishedAt, lang) })}`}
                  </p>
                </>
              ) : (
                <p className="font-semibold">{t('dashboard.noAlert')}</p>
              )}
            </div>
            {d.activeAlert ? (
              <div className="flex items-center gap-2">
                <StatusChip kind="alert" status={d.activeAlert.status} />
                <Link to={`/control/alerts/${d.activeAlert.id}`} className={btn.secondary} aria-label={lang === 'or' ? d.activeAlert.titleOr : d.activeAlert.title}><Icon name="chevronRight" /></Link>
              </div>
            ) : (
              <Link to="/control/alerts/new" className={btn.accent}><Icon name="plus" />{t('dashboard.create')}</Link>
            )}
          </section>

          <Kpis k={d.kpis} />

          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Card aria-labelledby="map-title" className="min-w-0">
              <h2 id="map-title" className="mb-2 text-lg font-bold">{t('map.title')}</h2>
              <MapView
                villages={d.map.villages}
                shelters={d.map.shelters}
                sos={d.map.sos}
                onSosClick={(id) => navigate(`/control/sos/${id}`)}
                labels={mapLabels}
              />
            </Card>
            <SosQueue items={d.queue} now={now} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card aria-labelledby="unack-title">
              <h2 id="unack-title" className="text-lg font-bold">{t('dashboard.unack.title')}</h2>
              {d.unacknowledged.length === 0 ? (
                <p className="mt-2 text-sm text-muted">{t('dashboard.unack.empty')}</p>
              ) : (
                <ul className="mt-2 divide-y divide-line">
                  {d.unacknowledged.map((v) => (
                    <li key={v.villageId} className="flex flex-wrap items-center gap-2 py-2">
                      <span className="min-w-0 flex-1 font-semibold">{pickName(lang, { name: v.villageName, nameOr: v.villageNameOr })}</span>
                      <span className="text-xs text-muted">{t('dashboard.unack.citizens', { n: v.citizenCount })}</span>
                      <StatusChip kind="ack" status={v.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card aria-labelledby="activity-title">
              <h2 id="activity-title" className="text-lg font-bold">{t('dashboard.activity.title')}</h2>
              {d.activity.length === 0 ? (
                <p className="mt-2 text-sm text-muted">{t('dashboard.activity.empty')}</p>
              ) : (
                <ol className="mt-2 space-y-2">
                  {[...d.activity].sort((a, b) => b.createdAt - a.createdAt).map((a) => (
                    <li key={a.id} className="flex gap-3 text-sm">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-navy" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold">{a.actorName}</span> · {t(activityLabelKey(a.action))}
                        <span className="block text-xs text-muted">{relativeTime(a.createdAt, now, lang)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
