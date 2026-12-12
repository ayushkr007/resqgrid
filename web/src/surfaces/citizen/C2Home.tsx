import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { AlertDTO, ShelterDTO } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, Loading, SavedCopyNote } from '../../components/ui';
import { formatDateTime, formatTime, relativeTime } from '../../lib/format';
import { directionsUrl, formatDistance, nearest } from '../../lib/geo';
import { orderGuidance } from '../../lib/guidance';
import { browserStore, getAck, saveAck } from '../../lib/storage';
import { pickName, useLang } from '../../lib/useLang';
import { newUuid } from '../../state/session';
import { PendingSyncBadge } from '../../components/PendingSyncBadge';
import { enqueue, retryItem } from '../../offline/sync';
import { useOutboxItem } from '../../offline/useLive';
import { GuidanceCard } from './GuidanceCard';
import { useActiveAlert, useResident } from './resident';

const store = browserStore('local');

function AlertCard({ alert, villageId }: { alert: AlertDTO; villageId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const [ack, setAck] = useState(() => getAck(store, alert.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Phase 3: the acknowledgement goes through the offline outbox, so it works without network.
  // "Received ✓" only once the server has it; until then it shows Pending Sync.
  const item = useOutboxItem(ack?.clientId);
  const waiting = item?.status === 'pending' || item?.status === 'syncing';
  const failed = item?.status === 'failed';

  async function acknowledge() {
    setBusy(true);
    setError(null);
    const clientId = ack?.clientId ?? newUuid();
    try {
      const at = Date.now();
      await enqueue('ack.confirm', { clientId, alertId: alert.id, villageId, source: 'citizen' }, clientId);
      saveAck(store, alert.id, at, clientId);
      setAck({ at, clientId });
    } catch (e) {
      setError(errorMessage(e, t('home.alert.ackFailed')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="alert-title" className="overflow-hidden rounded-2xl bg-red text-white shadow-sm">
      <div className="p-4">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide">
          <Icon name="alert" className="h-3.5 w-3.5" />
          {t(`severity.${alert.severity}`)}
        </p>
        <h2 id="alert-title" className="mt-2 text-2xl font-bold leading-tight">{lang === 'or' ? alert.titleOr : alert.title}</h2>
        <p className="mt-2 text-sm font-semibold text-white/90">{t('home.alert.source', { source: alert.source })}</p>
        <p className="text-sm text-white/90">
          {t('home.alert.issued', { time: formatDateTime(alert.issuedAt, lang) })} · {t('home.alert.validUntil', { time: formatDateTime(alert.expiresAt, lang) })}
        </p>
      </div>
      <div className="bg-[#A51F1F] p-3">
        {ack && waiting ? (
          <div role="status" className="flex min-h-touch flex-col items-center justify-center rounded-xl bg-[#FDEBD3] px-4 py-2 text-center text-[#8A3B05]">
            <PendingSyncBadge />
            <span className="mt-1 text-xs">{t('pendingSync.hint')}</span>
          </div>
        ) : ack && failed ? (
          <div role="alert" className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-[#9B1C1C]">
            <p>{t('home.alert.ackFailed')}</p>
            <button type="button" onClick={() => void retryItem(ack.clientId)} className="mt-1 inline-flex min-h-touch items-center gap-1.5 underline">
              <Icon name="sync" className="h-4 w-4" />{t('common.retry')}
            </button>
          </div>
        ) : ack ? (
          <p role="status" className="flex min-h-touch items-center justify-center gap-2 rounded-xl bg-[#DDF3E4] px-4 text-base font-bold text-[#14652F]">
            {t('home.alert.acked', { time: formatTime(item?.doneAt ?? ack.at, lang) })}
          </p>
        ) : (
          <button type="button" onClick={acknowledge} disabled={busy} className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-white px-4 text-lg font-bold text-red disabled:opacity-70">
            <Icon name="check" />
            {busy ? t('home.alert.acking') : t('home.alert.ack')}
          </button>
        )}
        {error && <p role="alert" className="mt-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-[#9B1C1C]">{error}</p>}
      </div>
    </section>
  );
}

function NoAlert() {
  const { t } = useTranslation();
  const items = ['check1', 'check2', 'check3', 'check4'];
  return (
    <Card>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Icon name="check" className="text-green" />
        {t('home.noAlert.title')}
      </h2>
      <p className="mt-1 text-sm text-muted">{t('home.noAlert.body')}</p>
      <h3 className="mt-4 text-sm font-bold">{t('home.noAlert.checklistTitle')}</h3>
      <ul className="mt-2 space-y-2">
        {items.map((k) => (
          <li key={k} className="flex items-start gap-2 text-sm">
            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-navy" aria-hidden="true" />
            {t(`home.noAlert.${k}`)}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ShelterCard({ villageId }: { villageId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const shelters = useApi((signal) => request('listShelters', { query: { villageId }, signal }), [villageId], { cacheKey: `shelters:${villageId}` });
  const villages = useApi((signal) => request('listVillages', { query: {}, signal }), [], { cacheKey: 'villages' });
  const village = villages.data?.find((v) => v.id === villageId);

  let content;
  if (shelters.loading) content = <Loading />;
  else if (!shelters.data) content = <ErrorBox message={errorMessage(shelters.error, t('common.offlineError'))} onRetry={shelters.reload} />;
  else if (shelters.data.length === 0) content = <p className="text-sm text-muted">{t('home.shelter.none')}</p>;
  else {
    const pick: { item: ShelterDTO; km: number | null } = village
      ? nearest(shelters.data, village) ?? { item: shelters.data[0]!, km: null }
      : { item: shelters.data[0]!, km: null };
    const s = pick.item;
    const pct = Math.min(100, Math.round((s.occupancy / s.capacity) * 100));
    content = (
      <div>
        <div className="flex flex-wrap items-start gap-2">
          <h3 className="min-w-0 flex-1 font-bold leading-snug">{pickName(lang, s)}</h3>
          <StatusChip kind="shelter" status={s.status} />
        </div>
        {pick.km !== null && <p className="text-sm text-muted">{t('home.shelter.away', { d: formatDistance(pick.km) })}</p>}
        <div className="mt-3" aria-label={t('home.shelter.people', { n: s.occupancy, cap: s.capacity })}>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-bg">
            <div className={`h-full rounded-full ${pct >= 90 ? 'bg-red' : pct > 0 ? 'bg-amber' : 'bg-green'}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-sm font-semibold">{t('home.shelter.people', { n: s.occupancy, cap: s.capacity })}</p>
        </div>
        <p className={`mt-1 text-xs ${s.status === 'stale' ? 'font-semibold text-amber' : 'text-muted'}`}>
          {s.status === 'stale' || s.lastVerifiedAt === null
            ? t('home.shelter.notVerified')
            : t('home.shelter.verified', { ago: relativeTime(s.lastVerifiedAt, Date.now(), lang) })}
        </p>
        <a href={directionsUrl(s.lat, s.lng)} target="_blank" rel="noopener noreferrer" className={`${btn.secondary} mt-3 w-full`}>
          <Icon name="navigate" />
          {t('home.shelter.directions')}
        </a>
        <Link to="/shelters" className={`${btn.link} mt-1`}>{t('sheltersList.seeAll')}</Link>
      </div>
    );
  }
  return (
    <Card aria-labelledby="shelter-title">
      <h2 id="shelter-title" className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted">
        <Icon name="shelter" className="h-4 w-4" />
        {t('home.shelter.title')}
      </h2>
      {shelters.fromCache && shelters.error && <div className="mb-2"><SavedCopyNote at={shelters.updatedAt} /></div>}
      {content}
    </Card>
  );
}

/** C2 — citizen home: alert + acknowledgement, what to do now, nearest shelter, SOS (in the layout). */
export default function C2Home() {
  const { t } = useTranslation();
  const lang = useLang();
  const { villageId, profile, isGuest } = useResident();
  const alert = useActiveAlert(villageId);

  if (!villageId) return null; // guarded by RequireResident
  const guidance = alert.data ? orderGuidance(alert.data.guidance, lang, profile).slice(0, 3) : [];

  return (
    <div className="space-y-4">
      {isGuest && (
        <p className="flex flex-wrap items-center gap-x-2 rounded-xl bg-[#E3E8F2] px-3 py-2 text-sm text-[#23304F]">
          {t('home.guestNote')}
          <Link to="/setup/phone" className="inline-flex min-h-touch min-w-touch items-center justify-center font-semibold underline">{t('home.login')}</Link>
        </p>
      )}
      {alert.fromCache && alert.error && <SavedCopyNote at={alert.updatedAt} />}

      {alert.loading ? (
        <Loading />
      ) : alert.error && !alert.fromCache ? (
        <ErrorBox message={errorMessage(alert.error, t('common.offlineError'))} onRetry={alert.reload} />
      ) : alert.data ? (
        <AlertCard key={alert.data.id} alert={alert.data} villageId={villageId} />
      ) : (
        <NoAlert />
      )}

      {guidance.length > 0 && (
        <section aria-labelledby="whatnow" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="whatnow" className="text-lg font-bold">{t('home.whatNow')}</h2>
            <Link to="/guidance" className={btn.link}>{t('home.seeAll')}</Link>
          </div>
          {guidance.map((g) => <GuidanceCard key={g.item.id} item={g.item} forHousehold={g.forHousehold} showReview={false} />)}
        </section>
      )}

      <ShelterCard villageId={villageId} />
    </div>
  );
}
