import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { SosStatus, SosType } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { useApi } from '../../api/useApi';
import { Icon, type IconName } from '../../components/Icon';
import { PendingSyncBadge } from '../../components/PendingSyncBadge';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, Loading } from '../../components/ui';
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
    <ol className="mt-3 space-y-2 border-l-2 border-line pl-4">
      <li className="relative text-sm">
        <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-muted" aria-hidden="true" />
        <span className="font-semibold">{t('requests.tl.saved')}</span> <span className="text-muted">{formatTime(row.createdAt, lang)}</span>
      </li>
      {row.timeline.map((e, i) => (
        <li key={`${e.status}-${i}`} className="relative text-sm">
          <span className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ${e.status === 'resolved' ? 'bg-green' : 'bg-navy'}`} aria-hidden="true" />
          <span className="font-semibold">{label(e.status)}</span> <span className="text-muted">{formatTime(e.at, lang)}</span>
        </li>
      ))}
    </ol>
  );
}

function RequestCard({ row }: { row: RequestRow }) {
  const { t } = useTranslation();
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const resolved = row.status === 'resolved';
  return (
    <article className={`rounded-2xl border p-4 ${resolved ? 'border-green bg-[#EAF7EE]' : 'border-line bg-white'}`}>
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${resolved ? 'bg-green text-white' : 'bg-[#FBDADA] text-red'}`}>
          <Icon name={resolved ? 'check' : TYPE_ICON[row.type]} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold">{t(`sos.type.${row.type}`)}</h2>
            {row.local === 'pending' && <PendingSyncBadge />}
            {row.local === 'syncing' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1C2] px-2.5 py-0.5 text-xs font-semibold text-[#7A4F00]">
                <Icon name="sync" className="h-3.5 w-3.5" />{t('requests.syncing')}
              </span>
            )}
            {row.local === 'failed' && (
              <span className="inline-flex items-center rounded-full bg-[#FBDADA] px-2.5 py-0.5 text-xs font-semibold text-[#9B1C1C]">{t('requests.failed')}</span>
            )}
            {row.status && <StatusChip kind="sos" status={row.status} />}
          </div>
          <p className="text-sm text-muted">
            {t('requests.people', { count: row.peopleCount })} · {t('requests.created', { time: relativeTime(row.createdAt, Date.now(), lang) })}
          </p>
          {row.assigneeName && <p className="mt-1 text-sm font-semibold">{t('requests.assignedTo', { name: row.assigneeName })}</p>}
          {resolved && <p className="mt-1 text-sm font-semibold text-[#14652F]">{t('requests.resolved')}</p>}
          {row.local === 'pending' && <p className="mt-1 text-xs text-muted">{t('pendingSync.hint')}</p>}
          {row.local === 'failed' && (
            <div className="mt-2">
              {row.lastError && <p className="text-xs text-[#9B1C1C]">{row.lastError}</p>}
              <button type="button" onClick={() => void retryItem(row.clientId)} className={`${btn.secondary} mt-1`}>
                <Icon name="sync" className="h-4 w-4" />{t('requests.retry')}
              </button>
            </div>
          )}
        </div>
      </div>
      {(row.timeline.length > 0 || row.local) && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={`${btn.link} mt-1`}>
          {open ? t('requests.timelineHide') : t('requests.timelineShow')}
        </button>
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
      <header>
        <h1 className="text-2xl font-bold">{t('requests.title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('requests.subtitle')}</p>
        {server.updatedAt && <p className="mt-1 text-xs text-muted">{t('requests.updated', { time: formatTime(server.updatedAt, lang) })}</p>}
      </header>
      <NeedsLoginBanner />
      {rows.length === 0 && server.loading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Card>
          <p className="font-semibold">{t('requests.empty')}</p>
          <Link to="/sos" className={`${btn.danger} mt-3 w-full`}>
            <Icon name="sos" />{t('requests.emptyCta')}
          </Link>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => <RequestCard key={r.clientId} row={r} />)}
        </div>
      )}
    </div>
  );
}
