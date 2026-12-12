import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { SosStatus, SosType } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { useApi } from '../../api/useApi';
import { Icon, type IconName } from '../../components/Icon';
import { PendingSyncBadge } from '../../components/PendingSyncBadge';
import { StatusChip } from '../../components/StatusChip';
import { btn, EmptyState, Loading, PageHeader } from '../../components/ui';
import { formatTime, relativeTime } from '../../lib/format';
import { mergeRequests, type RequestRow } from '../../lib/requests';
import { useLang } from '../../lib/useLang';
import { retryItem } from '../../offline/sync';
import { useMyRequests } from '../../offline/useLive';
import { useNetwork } from '../../state/network';
import { NeedsLoginBanner } from '../../offline/NeedsLoginBanner';

const TYPE_ICON: Record<SosType, IconName> = {
  evacuation: 'navigate', medical: 'plus', food_water: 'home', trapped: 'alert', other: 'sos',
};

function Timeline({ row }: { row: RequestRow }) {
  const { t } = useTranslation();
  const lang = useLang();
  const label = (s: SosStatus) =>
    s === 'assigned' && row.assigneeName ? t('requests.tl.assignedTo', { name: row.assigneeName }) : t(`requests.tl.${s}`);
  return (
    <div className="mt-2 rounded-xl bg-slate-50 px-3 py-3">
    <ol className="ml-1 space-y-2.5 border-l-2 border-slate-200 pl-4">
      <li className="relative text-sm">
        <span className="absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full bg-slate-500 ring-2 ring-slate-50" aria-hidden="true" />
        <span className="font-semibold text-slate-900">{t('requests.tl.saved')}</span> <span className="text-slate-600">{formatTime(row.createdAt, lang)}</span>
      </li>
      {row.timeline.map((e, i) => (
        <li key={`${e.status}-${i}`} className="relative break-words text-sm">
          <span className={`absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-slate-50 ${e.status === 'resolved' ? 'bg-green' : 'bg-teal-600'}`} aria-hidden="true" />
          <span className="font-semibold text-slate-900">{label(e.status)}</span> <span className="text-slate-600">{formatTime(e.at, lang)}</span>
        </li>
      ))}
    </ol>
    </div>
  );
}

function RequestCard({ row }: { row: RequestRow }) {
  const { t } = useTranslation();
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const resolved = row.status === 'resolved';
  return (
    <article className={`rounded-2xl border p-4 shadow-sm ${resolved ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${resolved ? 'bg-green text-white' : 'bg-red-50 text-red-700'}`}>
          <Icon name={resolved ? 'check' : TYPE_ICON[row.type]} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 break-words text-base font-bold text-slate-900">{t(`sos.type.${row.type}`)}</h2>
            {row.local === 'pending' && <PendingSyncBadge />}
            {row.local === 'syncing' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                <Icon name="sync" className="h-3.5 w-3.5" />{t('requests.syncing')}
              </span>
            )}
            {row.local === 'failed' && (
              <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">{t('requests.failed')}</span>
            )}
            {row.status && <StatusChip kind="sos" status={row.status} />}
          </div>
          <p className="mt-1 break-words text-sm text-slate-600">
            {t('requests.people', { count: row.peopleCount })} · {t('requests.created', { time: relativeTime(row.createdAt, Date.now(), lang) })}
          </p>
          {row.assigneeName && (
            <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-teal-50 px-2.5 py-1.5 text-sm font-semibold text-teal-900">
              <Icon name="user" className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <span className="min-w-0 break-words">{t('requests.assignedTo', { name: row.assigneeName })}</span>
            </p>
          )}
          {resolved && <p className="mt-1 text-sm font-semibold text-emerald-800">{t('requests.resolved')}</p>}
          {row.local === 'pending' && <p className="mt-1 break-words text-xs text-slate-600">{t('pendingSync.hint')}</p>}
          {row.local === 'failed' && (
            <div className="mt-2">
              {row.lastError && <p className="text-xs text-red-700">{row.lastError}</p>}
              <button type="button" onClick={() => void retryItem(row.clientId)} className={`${btn.secondary} mt-1`}>
                <Icon name="sync" className="h-4 w-4" />{t('requests.retry')}
              </button>
            </div>
          )}
        </div>
      </div>
      {(row.timeline.length > 0 || row.local) && (
        <div className="mt-2 border-t border-slate-200/80 pt-1">
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={btn.link}>
            <Icon name="clock" className="h-4 w-4 shrink-0" />
            {open ? t('requests.timelineHide') : t('requests.timelineShow')}
          </button>
        </div>
      )}
      {open && <Timeline row={row} />}
    </article>
  );
}

/** C6 — My requests: what this phone saved (Pending Sync) merged with what the server knows. */
export default function C6MyRequests() {
  const { t } = useTranslation();
  const lang = useLang();
  const online = useNetwork((s) => s.online);
  const local = useMyRequests();
  const server = useApi((signal) => request('mySos', { signal }), [], { cacheKey: 'mySos', pollMs: 5_000, enabled: online });
  const rows = mergeRequests(local.filter((l) => l.req.by === 'resident'), server.data ?? []);

  return (
    <div className="space-y-4">
      <div>
        <PageHeader title={t('requests.title')} subtitle={t('requests.subtitle')} />
        {server.updatedAt && (
          <p className="-mt-3 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
            <Icon name="sync" className="h-3.5 w-3.5 shrink-0" />
            {t('requests.updated', { time: formatTime(server.updatedAt, lang) })}
          </p>
        )}
      </div>
      <NeedsLoginBanner />
      {rows.length === 0 && server.loading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="list"
          title={t('requests.empty')}
          action={(
            <Link to="/sos" className={`${btn.sos} w-full`}>
              <Icon name="sos" />{t('requests.emptyCta')}
            </Link>
          )}
        />
      ) : (
        <div className="space-y-3">
          {rows.map((r) => <RequestCard key={r.clientId} row={r} />)}
        </div>
      )}
    </div>
  );
}
