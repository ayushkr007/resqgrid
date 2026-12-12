import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ShelterDTO, ShelterStatus } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { MapView } from '../../components/MapView';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, Loading, SavedCopyNote } from '../../components/ui';
import { relativeTime } from '../../lib/format';
import { directionsUrl, formatDistance } from '../../lib/geo';
import { FACILITY_KEYS, fillPct, isUnverified, SUPPLY_KEYS, sortByDistance } from '../../lib/shelter';
import { pickName, useLang } from '../../lib/useLang';
import { useResident } from './resident';

type Point = { lat: number; lng: number };

/** Ask for GPS once (8 s). Falls back silently to the village: a refusal is not an error here. */
function useGpsOnce(): Point | null {
  const [pos, setPos] = useState<Point | null>(null);
  useEffect(() => {
    if (!('geolocation' in navigator)) return;
    let live = true;
    navigator.geolocation.getCurrentPosition(
      (p) => { if (live) setPos({ lat: p.coords.latitude, lng: p.coords.longitude }); },
      () => undefined,
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60_000 },
    );
    return () => { live = false; };
  }, []);
  return pos;
}

function ShelterItem({ s, km }: { s: ShelterDTO; km: number | null }) {
  const { t } = useTranslation();
  const lang = useLang();
  const pct = fillPct(s.occupancy, s.capacity);
  const unverified = isUnverified(s.status, s.lastVerifiedAt);
  const short = SUPPLY_KEYS.filter((k) => s.supplies && s.supplies[k] !== 'ok');
  return (
    <Card as="article" aria-labelledby={`sh-${s.id}`}>
      <div className="flex flex-wrap items-start gap-2">
        <h2 id={`sh-${s.id}`} className="min-w-0 flex-1 text-base font-bold leading-snug">{pickName(lang, s)}</h2>
        <StatusChip kind="shelter" status={s.status} />
      </div>
      {km !== null && <p className="text-sm text-muted">{t('sheltersList.away', { d: formatDistance(km) })}</p>}

      <div className="mt-3">
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-bg" aria-hidden="true">
          <div className={`h-full rounded-full ${pct >= 90 ? 'bg-red' : pct > 0 ? 'bg-amber' : 'bg-green'}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1 text-sm font-semibold">{t('sheltersList.people', { n: s.occupancy, cap: s.capacity })}</p>
      </div>

      {short.length > 0 && s.supplies && (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t('shelter.supplies')}>
          {short.map((k) => (
            <li key={k} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${s.supplies![k] === 'out' ? 'bg-[#FBDADA] text-[#9B1C1C]' : 'bg-[#FDEBD3] text-[#8A3B05]'}`}>
              {t(s.supplies![k] === 'out' ? 'sheltersList.supplyOut' : 'sheltersList.supplyLow', { item: t(`shelter.supply.${k}`) })}
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-3 text-xs font-bold uppercase tracking-wide text-muted">{t('sheltersList.facilities')}</h3>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {FACILITY_KEYS.filter((k) => s.facilities[k]).map((k) => (
          <li key={k} className="inline-flex items-center gap-1 rounded-full bg-[#E3E8F2] px-2.5 py-1 text-xs font-semibold text-[#23304F]">
            <Icon name="check" className="h-3.5 w-3.5 shrink-0" />
            {t(`sheltersList.facility.${k}`)}
          </li>
        ))}
      </ul>

      <p className={`mt-2 text-xs ${unverified ? 'font-semibold text-amber' : 'text-muted'}`}>
        {unverified || s.lastVerifiedAt === null
          ? t('sheltersList.notVerified')
          : t('sheltersList.verified', { ago: relativeTime(s.lastVerifiedAt, Date.now(), lang) })}
      </p>
      <a href={directionsUrl(s.lat, s.lng)} target="_blank" rel="noopener noreferrer" className={`${btn.secondary} mt-3 w-full`}>
        <Icon name="navigate" />
        {t('sheltersList.directions')}
      </a>
    </Card>
  );
}

/** C4 — every shelter near the citizen: map plus a nearest-first list. The list works offline. */
export default function C4Shelters() {
  const { t } = useTranslation();
  const lang = useLang();
  const { villageId } = useResident();
  const gps = useGpsOnce();
  const shelters = useApi(
    (signal) => request('listShelters', { query: villageId ? { villageId } : {}, signal }),
    [villageId],
    { cacheKey: `c4-shelters:${villageId ?? 'all'}`, pollMs: 60_000 },
  );
  const villages = useApi((signal) => request('listVillages', { query: {}, signal }), [], { cacheKey: 'villages' });
  const village = villages.data?.find((v) => v.id === villageId) ?? null;
  const from: Point | null = gps ?? village;

  const sorted = useMemo(() => sortByDistance(shelters.data ?? [], from), [shelters.data, from?.lat, from?.lng]);
  const pins = useMemo(() => (shelters.data ?? []).map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: pickName(lang, s), status: s.status })), [shelters.data, lang]);
  const you = useMemo(() => (gps ? { ...gps, label: t('sheltersList.youAreHere') } : undefined), [gps, t]);
  const labels = useMemo(() => ({
    shelterStatus: (st: ShelterStatus) => t(`status.shelter.${st}`),
    sosPriority: () => '',
    ack: () => '',
  }), [t]);

  let list;
  if (shelters.loading) list = <Loading />;
  else if (!shelters.data) list = <ErrorBox message={errorMessage(shelters.error, t('common.offlineError'))} onRetry={shelters.reload} />;
  else if (shelters.data.length === 0) list = <Card><p className="text-sm text-muted">{t('sheltersList.none')}</p></Card>;
  else list = <div className="space-y-3">{sorted.map(({ item, km }) => <ShelterItem key={item.id} s={item} km={km} />)}</div>;

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold">{t('sheltersList.title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('sheltersList.subtitle')}</p>
      </header>
      {shelters.fromCache && shelters.error && <SavedCopyNote at={shelters.updatedAt} />}
      <MapView
        shelters={pins}
        you={you}
        focus={!pins.length && from ? { ...from, zoom: 13 } : undefined}
        heightClass="h-[240px] md:h-[360px]"
        legend={gps ? ['shelterStatus', 'you'] : ['shelterStatus']}
        labels={labels}
      />
      {from && (
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <Icon name="pin" className="h-4 w-4 shrink-0" />
          {gps ? t('sheltersList.usingGps') : t('sheltersList.usingVillage', { village: village ? pickName(lang, village) : '' })}
        </p>
      )}
      {list}
    </div>
  );
}
