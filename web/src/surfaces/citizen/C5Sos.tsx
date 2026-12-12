import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { SosType, Vulnerability } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { useApi } from '../../api/useApi';
import { Icon, type IconName } from '../../components/Icon';
import { btn, Card, FieldError, IconTile, inputCls } from '../../components/ui';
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

/** Small numbered marker in front of each form section (decorative). */
function StepNo({ n }: { n: number }) {
  return (
    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-bold text-teal-800 ring-1 ring-inset ring-teal-200" aria-hidden="true">{n}</span>
  );
}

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
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <IconTile name="pin" tone="amber" />
          <p className="min-w-0 flex-1 self-center break-words font-semibold text-slate-900">{t('sos.needVillage')}</p>
        </div>
        <Link to="/setup/village" className={`${btn.primary} w-full`}>{t('sos.goSetup')}</Link>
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
    <div className="space-y-4 pb-4">
      <header className="flex items-start gap-3">
        <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red text-white shadow-sm" aria-hidden="true">
          <Icon name="sos" className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-2xl font-bold leading-tight tracking-tight text-slate-900">{isVolunteer ? t('sos.volunteerTitle') : t('sos.title')}</h1>
          <p className="mt-1 break-words text-sm text-slate-600">{isVolunteer ? t('sos.volunteerSubtitle') : t('sos.subtitle')}</p>
        </div>
      </header>

      <Card as="div">
      <fieldset>
        <legend className="flex items-center gap-2 text-base font-bold text-slate-900"><StepNo n={1} /><span className="min-w-0 break-words">{t('sos.typeLabel')}</span></legend>
        <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-describedby={errors.type ? 'type-error' : undefined}>
          {SOS_TYPES.map((type) => {
            const on = form.type === type;
            return (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set('type', type)}
                className={`relative flex gap-2 rounded-xl border-2 p-3 text-left text-base font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 ${
                  on ? 'border-red bg-red-50 text-red-900' : 'border-slate-200 bg-white text-slate-900 hover:border-red-300 hover:bg-red-50/40'
                } ${type === 'other' ? 'col-span-2 min-h-[64px] flex-row items-center gap-3' : 'min-h-[96px] flex-col items-start justify-center'}`}
              >
                <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${on ? 'bg-red text-white' : 'bg-red-50 text-red-700'}`}>
                  <Icon name={TYPE_ICON[type]} className="h-5 w-5" />
                </span>
                <span className="min-w-0 max-w-full break-words pr-1 leading-snug">{t(`sos.type.${type}`)}</span>
                {on && <Icon name="check" className="absolute right-2.5 top-2.5 h-5 w-5 text-red-700" />}
              </button>
            );
          })}
        </div>
        <FieldError id="type-error" message={errors.type ? t('sos.chooseType') : undefined} />
      </fieldset>
      </Card>

      <Card as="div">
        <p id="people-label" className="flex items-center gap-2 text-base font-bold text-slate-900"><StepNo n={2} /><span className="min-w-0 break-words">{t('sos.people')}</span></p>
        <div className="mt-3 flex items-center justify-center gap-3" role="group" aria-labelledby="people-label">
          <button type="button" aria-label={t('sos.fewer')} onClick={() => set('peopleCount', clampPeople(form.peopleCount - 1))} disabled={form.peopleCount <= 1}
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-slate-300 bg-white text-2xl font-bold text-slate-900 shadow-sm transition-colors hover:border-teal-600 hover:text-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-40">−</button>
          <input
            type="number" inputMode="numeric" min={1} max={200} aria-labelledby="people-label"
            value={form.peopleCount}
            onChange={(e) => set('peopleCount', clampPeople(Number(e.target.value)))}
            className="h-14 w-24 rounded-2xl border border-slate-300 bg-slate-50 text-center text-2xl font-bold text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
          <button type="button" aria-label={t('sos.more')} onClick={() => set('peopleCount', clampPeople(form.peopleCount + 1))} disabled={form.peopleCount >= 200}
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-slate-300 bg-white text-2xl font-bold text-slate-900 shadow-sm transition-colors hover:border-teal-600 hover:text-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-40">+</button>
        </div>
      </Card>

      <Card as="div">
      <fieldset>
        <legend className="flex items-center gap-2 text-base font-bold text-slate-900"><StepNo n={3} /><span className="min-w-0 break-words">{t('sos.vulnerable')}</span></legend>
        {session.actorKind === 'citizen' && <p className="mt-1 break-words text-xs text-slate-600">{t('sos.vulnerableHint')}</p>}
        <div className="mt-3 grid gap-2">
          {VULNERABILITY_KEYS.map((k) => (
            <label key={k} className="flex min-h-touch cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 transition-colors hover:border-teal-600 has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50">
              <input
                type="checkbox" className="h-5 w-5 shrink-0 accent-teal-700"
                checked={form.vulnerability[k]}
                onChange={(e) => set('vulnerability', { ...form.vulnerability, [k]: e.target.checked } as Vulnerability)}
              />
              <span className="min-w-0 break-words text-base font-semibold text-slate-900">{t(`profile.${k}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      </Card>

      <p className="flex items-center gap-2.5 rounded-2xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-sm font-semibold text-slate-800" role="status">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-teal-700" aria-hidden="true">
          <Icon name="pin" className="h-4 w-4" />
        </span>
        <span className="min-w-0 break-words">{location}</span>
      </p>

      {isVolunteer && (
        <Card as="div">
          <p className="text-sm text-slate-600">{t('sos.forVillage', { village: villageName || villageId })}</p>
          <label htmlFor="callback" className="mt-2 block text-sm font-semibold">{t('sos.callback')}</label>
          <div className="mt-1 flex items-stretch">
            <span className="inline-flex items-center rounded-l-xl border border-r-0 border-slate-300 bg-slate-50 px-3 text-base font-semibold text-slate-700">+91</span>
            <input
              id="callback" type="tel" inputMode="numeric" autoComplete="off" maxLength={11}
              value={form.callbackPhone}
              onChange={(e) => set('callbackPhone', e.target.value.replace(/[^\d ]/g, ''))}
              aria-describedby="callback-hint callback-error"
              className={`${inputCls} mt-0 min-w-0 rounded-l-none`}
            />
          </div>
          <p id="callback-hint" className="mt-1 text-xs text-slate-600">{t('sos.callbackHint')}</p>
          <FieldError id="callback-error" message={errors.callbackPhone ? t('sos.callbackInvalid') : undefined} />
        </Card>
      )}

      <Card as="div">
        <label htmlFor="note" className="block text-sm font-semibold text-slate-900">{t('sos.note')}</label>
        <textarea
          id="note" rows={2} maxLength={500} value={form.note} placeholder={t('sos.notePlaceholder')}
          onChange={(e) => set('note', e.target.value)}
          className={`${inputCls} py-2 leading-relaxed`}
        />
      </Card>

      {saveError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{saveError}</p>}

      <button
        type="button" onClick={send} disabled={saving}
        aria-describedby={!form.type ? 'send-hint' : undefined}
        className={`${btn.sos} min-h-[64px] w-full rounded-2xl text-xl`}
      >
        <Icon name="sos" className="h-7 w-7" />
        {saving ? t('sos.sending') : t('sos.send')}
      </button>
      {!form.type && <p id="send-hint" className="-mt-2 text-center text-sm text-slate-600">{t('sos.chooseType')}</p>}

      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-3 text-center">
        {sms ? (
          <a href={sms} className={btn.text}>
            <Icon name="phone" className="h-4 w-4" />
            {t('sos.sms')}
          </a>
        ) : (
          <span aria-disabled="true" className="inline-flex min-h-touch items-center gap-2 font-semibold text-slate-600 line-through decoration-1">
            <Icon name="phone" className="h-4 w-4" />
            {t('sos.sms')}
          </span>
        )}
        <p className="break-words text-xs text-slate-600">{sms ? t('sos.smsHint') : t('sos.smsNone')}</p>
      </div>
    </div>
  );
}
