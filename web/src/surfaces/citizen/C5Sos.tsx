import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { SosType, Vulnerability } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { useApi } from '../../api/useApi';
import { Icon, type IconName } from '../../components/Icon';
import { btn, FieldError, inputCls } from '../../components/ui';
import { db } from '../../offline/db';
import { enqueue } from '../../offline/sync';
import {
  buildSosPayload, clampPeople, smsBody, smsHref, SOS_TYPES, usableGps, VULNERABILITY_KEYS, vulnerabilityFromProfile,
  type GpsFix, type SosForm,
} from '../../lib/sos';
import { pickName, useLang } from '../../lib/useLang';
import { newUuid, useSession } from '../../state/session';

const TYPE_ICON: Record<SosType, IconName> = {
  evacuation: 'navigate', medical: 'plus', food_water: 'home', trapped: 'alert', other: 'sos',
};

type GpsState = { state: 'locating' } | { state: 'gps'; fix: GpsFix } | { state: 'none' };

/** Asks for the phone's location once (8 s, low accuracy is fine); falls back to the village. */
function useGps(): GpsState {
  const [gps, setGps] = useState<GpsState>(() => (typeof navigator !== 'undefined' && 'geolocation' in navigator ? { state: 'locating' } : { state: 'none' }));
  useEffect(() => {
    if (gps.state !== 'locating') return;
    let done = false;
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (done) return;
        done = true;
        const fix = usableGps({ lat: p.coords.latitude, lng: p.coords.longitude });
        setGps(fix ? { state: 'gps', fix } : { state: 'none' });
      },
      () => { if (!done) { done = true; setGps({ state: 'none' }); } },
      { enableHighAccuracy: false, timeout: 8_000, maximumAge: 5 * 60_000 },
    );
    const guard = setTimeout(() => { if (!done) { done = true; setGps({ state: 'none' }); } }, 9_000);
    return () => clearTimeout(guard);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return gps;
}

/**
 * C5 — Send SOS. Citizens and guests at /sos; volunteers at /field/sos (for a resident).
 * The request is saved on the phone first (outbox) and sent when there is network.
 */
export default function C5Sos() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const session = useSession();
  const isVolunteer = session.actorKind === 'staff' && session.staff?.role === 'volunteer';
  const isResident = session.actorKind === 'citizen' || session.actorKind === 'guest';
  const villageId = isVolunteer
    ? session.staff?.jurisdiction.type === 'village' ? session.staff.jurisdiction.id : null
    : session.citizen?.villageId ?? session.villageId;

  const villages = useApi((signal) => request('listVillages', { query: {}, signal }), [], { cacheKey: 'villages' });
  const village = villages.data?.find((v) => v.id === villageId) ?? null;
  const gps = useGps();

  const [form, setForm] = useState<SosForm>(() => ({
    type: null,
    peopleCount: 1,
    vulnerability: vulnerabilityFromProfile(session.actorKind === 'citizen' ? session.citizen?.profile : null),
    note: '',
    callbackPhone: '',
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const fix = gps.state === 'gps' ? gps.fix : null;
  const villageName = village ? pickName(lang, village) : '';
  const sms = useMemo(
    () => smsHref(import.meta.env.VITE_SMS_FALLBACK_NUMBER, smsBody({ ...form, villageName: village?.name ?? villageId ?? '', gps: fix })),
    [form, village, villageId, fix],
  );

  if (!isVolunteer && !isResident) return <Navigate to="/setup" replace />;
  if (!villageId) {
    return (
      <div className="space-y-3 rounded-2xl border border-line bg-white p-4">
        <p className="font-semibold">{t('sos.needVillage')}</p>
        <Link to="/setup/village" className={btn.primary}>{t('sos.goSetup')}</Link>
      </div>
    );
  }

  const set = <K extends keyof SosForm>(k: K, v: SosForm[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => { const { [k]: _drop, ...rest } = e; return rest; });
  };

  async function send() {
    const clientId = newUuid();
    const built = buildSosPayload(form, { clientId, villageId: villageId!, gps: fix, allowCallback: isVolunteer });
    if (!built.ok) {
      setErrors(built.fields);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const p = built.payload;
      await db.myRequests.put({
        clientId, createdAt: Date.now(), villageId: p.villageId, type: p.type, peopleCount: p.peopleCount,
        vulnerability: p.vulnerability, note: p.note, by: isVolunteer ? 'volunteer' : 'resident', callbackPhone: p.callbackPhone,
      });
      await enqueue('sos.create', p, clientId);
      navigate(isVolunteer ? '/field' : '/my-requests', { replace: true });
    } catch (e) {
      console.error(e);
      setSaveError(t('sos.saveFailed'));
      setSaving(false);
    }
  }

  const location =
    gps.state === 'locating' ? t('sos.location.locating')
      : gps.state === 'gps' ? t('sos.location.gps')
        : villageName ? t('sos.location.village', { village: villageName }) : t('sos.location.villageUnknown');

  return (
    <div className="space-y-5 pb-4">
      <header>
        <h1 className="text-2xl font-bold">{isVolunteer ? t('sos.volunteerTitle') : t('sos.title')}</h1>
        <p className="mt-1 text-sm text-muted">{isVolunteer ? t('sos.volunteerSubtitle') : t('sos.subtitle')}</p>
      </header>

      <fieldset>
        <legend className="text-base font-bold">{t('sos.typeLabel')}</legend>
        <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-describedby={errors.type ? 'type-error' : undefined}>
          {SOS_TYPES.map((type) => {
            const on = form.type === type;
            return (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set('type', type)}
                className={`flex min-h-[64px] items-center gap-2 rounded-xl border-2 px-3 text-left text-base font-semibold ${
                  on ? 'border-red bg-[#FBDADA] text-[#7F1D1D]' : 'border-line bg-white text-ink'
                } ${type === 'other' ? 'col-span-2' : ''}`}
              >
                <Icon name={TYPE_ICON[type]} className="h-6 w-6 shrink-0" />
                <span className="min-w-0">{t(`sos.type.${type}`)}</span>
                {on && <Icon name="check" className="ml-auto h-5 w-5 shrink-0" />}
              </button>
            );
          })}
        </div>
        <FieldError id="type-error" message={errors.type ? t('sos.chooseType') : undefined} />
      </fieldset>

      <div>
        <p id="people-label" className="text-base font-bold">{t('sos.people')}</p>
        <div className="mt-2 flex items-center gap-3" role="group" aria-labelledby="people-label">
          <button type="button" aria-label={t('sos.fewer')} onClick={() => set('peopleCount', clampPeople(form.peopleCount - 1))} disabled={form.peopleCount <= 1}
            className="flex h-14 w-14 items-center justify-center rounded-full border border-line bg-white text-2xl font-bold disabled:opacity-40">−</button>
          <input
            type="number" inputMode="numeric" min={1} max={200} aria-labelledby="people-label"
            value={form.peopleCount}
            onChange={(e) => set('peopleCount', clampPeople(Number(e.target.value)))}
            className="h-14 w-20 rounded-xl border border-line bg-white text-center text-2xl font-bold"
          />
          <button type="button" aria-label={t('sos.more')} onClick={() => set('peopleCount', clampPeople(form.peopleCount + 1))} disabled={form.peopleCount >= 200}
            className="flex h-14 w-14 items-center justify-center rounded-full border border-line bg-white text-2xl font-bold disabled:opacity-40">+</button>
        </div>
      </div>

      <fieldset>
        <legend className="text-base font-bold">{t('sos.vulnerable')}</legend>
        {session.actorKind === 'citizen' && <p className="text-xs text-muted">{t('sos.vulnerableHint')}</p>}
        <div className="mt-2 space-y-2">
          {VULNERABILITY_KEYS.map((k) => (
            <label key={k} className="flex min-h-touch items-center gap-3 rounded-xl border border-line bg-white px-3">
              <input
                type="checkbox" className="h-5 w-5 accent-[#0B1530]"
                checked={form.vulnerability[k]}
                onChange={(e) => set('vulnerability', { ...form.vulnerability, [k]: e.target.checked } as Vulnerability)}
              />
              <span className="text-base">{t(`profile.${k}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <p className="flex items-center gap-2 rounded-xl bg-[#E3E8F2] px-3 py-2 text-sm font-semibold text-[#23304F]" role="status">
        <Icon name="pin" className="h-4 w-4 shrink-0" />
        {location}
      </p>

      {isVolunteer && (
        <div>
          <p className="text-sm text-muted">{t('sos.forVillage', { village: villageName || villageId })}</p>
          <label htmlFor="callback" className="mt-2 block text-sm font-semibold">{t('sos.callback')}</label>
          <div className="mt-1 flex items-stretch">
            <span className="inline-flex items-center rounded-l-lg border border-r-0 border-line bg-bg px-3 text-base text-muted">+91</span>
            <input
              id="callback" type="tel" inputMode="numeric" autoComplete="off" maxLength={11}
              value={form.callbackPhone}
              onChange={(e) => set('callbackPhone', e.target.value.replace(/[^\d ]/g, ''))}
              aria-describedby="callback-hint callback-error"
              className={`${inputCls} mt-0 rounded-l-none`}
            />
          </div>
          <p id="callback-hint" className="mt-1 text-xs text-muted">{t('sos.callbackHint')}</p>
          <FieldError id="callback-error" message={errors.callbackPhone ? t('sos.callbackInvalid') : undefined} />
        </div>
      )}

      <div>
        <label htmlFor="note" className="block text-sm font-semibold">{t('sos.note')}</label>
        <textarea
          id="note" rows={2} maxLength={500} value={form.note} placeholder={t('sos.notePlaceholder')}
          onChange={(e) => set('note', e.target.value)}
          className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-base focus:border-blue"
        />
      </div>

      {saveError && <p role="alert" className="rounded-xl bg-[#FBDADA] px-3 py-2 text-sm font-semibold text-[#9B1C1C]">{saveError}</p>}

      <button
        type="button" onClick={send} disabled={saving}
        aria-describedby={!form.type ? 'send-hint' : undefined}
        className="flex min-h-[64px] w-full items-center justify-center gap-3 rounded-2xl bg-red px-4 text-xl font-bold text-white shadow-lg disabled:opacity-60"
      >
        <Icon name="sos" className="h-7 w-7" />
        {saving ? t('sos.sending') : t('sos.send')}
      </button>
      {!form.type && <p id="send-hint" className="-mt-3 text-center text-sm text-muted">{t('sos.chooseType')}</p>}

      <div className="rounded-xl border border-line bg-white p-3 text-center">
        {sms ? (
          <a href={sms} className="inline-flex min-h-touch items-center gap-2 font-semibold text-blue underline">
            <Icon name="phone" className="h-4 w-4" />
            {t('sos.sms')}
          </a>
        ) : (
          <span aria-disabled="true" className="inline-flex min-h-touch items-center gap-2 font-semibold text-muted line-through decoration-1">
            <Icon name="phone" className="h-4 w-4" />
            {t('sos.sms')}
          </span>
        )}
        <p className="text-xs text-muted">{sms ? t('sos.smsHint') : t('sos.smsNone')}</p>
      </div>
    </div>
  );
}
