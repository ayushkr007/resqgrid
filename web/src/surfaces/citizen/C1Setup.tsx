import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HouseholdProfile as HouseholdSchema, type HouseholdProfile, type Lang, type VillageDTO } from '@resqgrid/contracts';
import { isApiError, request } from '../../api/client';
import { errorMessage } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { btn, Card, ErrorBox, IconTile, inputCls } from '../../components/ui';
import { applyOtpInput, formatMobile, isIndianMobile, OTP_LENGTH, parsePastedOtp } from '../../lib/otp';
import { useLang } from '../../lib/useLang';
import { useSetup } from '../../state/setup';
import { getDeviceId, useSession } from '../../state/session';
import { SetupShell } from './SetupShell';
import { VillagePicker } from './VillagePicker';

// ── Step 1: language ─────────────────────────────────────────────────────────
export function C1Language() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const setLang = useSession((s) => s.setLang);
  const choose = (lang: Lang) => {
    setLang(lang);
    navigate('/setup/phone');
  };
  const options: { lang: Lang; label: string; hintKey: string; odia: boolean }[] = [
    { lang: 'or', label: 'ଓଡ଼ିଆ', hintKey: 'setup.language.orHint', odia: true },
    { lang: 'en', label: 'English', hintKey: 'setup.language.enHint', odia: false },
  ];
  return (
    <SetupShell step={1} title={t('setup.language.title')} subtitle={t('setup.language.subtitle')}>
      <div className="grid gap-3">
        {options.map((o) => (
          <button
            key={o.lang}
            type="button"
            lang={o.lang}
            onClick={() => choose(o.lang)}
            className="group flex min-h-[88px] items-center gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left shadow-sm transition-[border-color,box-shadow] hover:border-teal-600 hover:shadow-md focus-visible:border-teal-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
          >
            <IconTile name="globe" className="h-12 w-12" />
            <span className="min-w-0 flex-1">
              <span className={`block break-words text-2xl font-bold text-slate-900 ${o.odia ? 'font-odia' : ''}`}>{o.label}</span>
              <span className="block break-words text-sm text-slate-600">{t(o.hintKey)}</span>
            </span>
            <Icon name="chevronRight" className="h-6 w-6 shrink-0 text-slate-500 transition-colors group-hover:text-teal-700" />
          </button>
        ))}
      </div>
    </SetupShell>
  );
}

// ── Step 2: mobile number ────────────────────────────────────────────────────
export function C1Phone() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const { phone: savedPhone, setPhone, setOtpRequest } = useSetup();
  const [phone, setLocal] = useState(savedPhone);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isIndianMobile(phone)) {
      setError(t('setup.phone.invalid'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await request('citizenOtp', { body: { phone, lang } });
      setPhone(phone);
      setOtpRequest(res);
      navigate('/setup/otp');
    } catch (err) {
      if (isApiError(err) && err.code === 'RATE_LIMIT') {
        setError(t('setup.phone.rateLimited', { min: Math.max(1, Math.ceil((err.retryAfterSec ?? 60) / 60)) }));
      } else {
        setError(errorMessage(err, t('common.offlineError')));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <SetupShell step={2} title={t('setup.phone.title')} subtitle={t('setup.phone.subtitle')}>
      <Card as="div">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="phone" className="block text-sm font-semibold text-slate-900">{t('setup.phone.label')}</label>
          <div className="mt-1.5 flex items-stretch overflow-hidden rounded-xl border border-slate-300 bg-white transition-colors focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600/20">
            <span className="flex items-center gap-1.5 border-r border-slate-200 bg-slate-50 px-3 text-lg font-semibold text-slate-700" aria-hidden="true"><Icon name="phone" className="h-4 w-4 text-teal-700" />+91</span>
            <input
              id="phone"
              name="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              value={phone}
              onChange={(e) => setLocal(e.target.value.replace(/\D/g, '').slice(0, 10))}
              aria-invalid={!!error}
              aria-describedby="phone-hint"
              className="min-h-[56px] w-full min-w-0 bg-white px-3 text-xl font-semibold tracking-wider text-slate-900 outline-none"
            />
          </div>
          <p id="phone-hint" className="mt-1.5 text-xs text-slate-600">{t('setup.phone.hint')}</p>
        </div>
        {error && <ErrorBox message={error} />}
        <button type="submit" disabled={busy} className={`${btn.primary} w-full`}>
          {busy ? t('setup.phone.sending') : t('setup.phone.send')}
        </button>
      </form>
      </Card>
    </SetupShell>
  );
}

// ── Step 3: OTP ──────────────────────────────────────────────────────────────
const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function C1Otp() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const setup = useSetup();
  const setCitizen = useSession((s) => s.setCitizen);
  const [boxes, setBoxes] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  // Set once verification succeeds, so clearing the setup state does not bounce back to /setup/phone.
  const finished = useRef(false);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => refs.current[0]?.focus(), []);

  if (!finished.current && (!setup.otpRequestId || !setup.phone)) return <Navigate to="/setup/phone" replace />;

  const expired = setup.expiresAt !== null && now >= setup.expiresAt;
  const resendIn = setup.resendAt ? Math.ceil((setup.resendAt - now) / 1000) : 0;
  const code = boxes.join('');

  const setAt = (i: number, raw: string) => {
    const r = applyOtpInput(boxes, i, raw);
    setBoxes(r.boxes);
    setError(null);
    if (raw) refs.current[r.focus]?.focus();
  };
  const onKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !boxes[i] && i > 0) {
      e.preventDefault();
      const next = [...boxes];
      next[i - 1] = '';
      setBoxes(next);
      refs.current[i - 1]?.focus();
    }
  };
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const digits = parsePastedOtp(e.clipboardData.getData('text'));
    if (digits) {
      e.preventDefault();
      setBoxes(digits);
      refs.current[OTP_LENGTH - 1]?.focus();
    }
  };

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (code.length !== OTP_LENGTH) {
      setError(t('setup.otp.incomplete'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await request('citizenVerify', {
        body: { otpRequestId: setup.otpRequestId!, phone: setup.phone, otp: code, deviceId: getDeviceId() },
      });
      finished.current = true;
      setCitizen(res.token, res.expiresAt, res.citizen);
      navigate(res.isNew || !res.citizen.villageId ? '/setup/village' : '/home', { replace: true });
      setup.clear();
    } catch (err) {
      // Wrong code (tries left), locked, expired — the server's message says which.
      setError(isApiError(err) && err.fields?.otp ? err.fields.otp : errorMessage(err, t('common.offlineError')));
      setBoxes(Array(OTP_LENGTH).fill(''));
      refs.current[0]?.focus();
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError(null);
    try {
      const res = await request('citizenOtp', { body: { phone: setup.phone, lang } });
      setup.setOtpRequest(res);
      setBoxes(Array(OTP_LENGTH).fill(''));
    } catch (err) {
      setError(isApiError(err) && err.code === 'RATE_LIMIT'
        ? t('setup.phone.rateLimited', { min: Math.max(1, Math.ceil((err.retryAfterSec ?? 60) / 60)) })
        : errorMessage(err, t('common.offlineError')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SetupShell step={3} title={t('setup.otp.title')} subtitle={t('setup.otp.sentTo', { phone: formatMobile(setup.phone) })}>
      {setup.demoOtp && (
        <div role="note" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-slate-900">
          <IconTile name="key" tone="amber" className="bg-white" />
          <div className="min-w-0">
            <p className="break-words text-lg font-bold tracking-wide">{t('setup.otp.demoBanner', { code: setup.demoOtp })}</p>
            <p className="break-words text-xs font-semibold text-amber-900">{t('setup.otp.demoNote')}</p>
          </div>
        </div>
      )}
      <Card as="div">
      <form onSubmit={verify} noValidate className="space-y-4">
        <fieldset>
          <legend className="text-sm font-semibold text-slate-900">{t('setup.otp.label')}</legend>
          <div className="mt-2 grid grid-cols-6 gap-2">
            {boxes.map((d, i) => (
              <input
                key={i}
                ref={(el) => { refs.current[i] = el; }}
                value={d}
                onChange={(e) => setAt(i, e.target.value)}
                onKeyDown={(e) => onKey(i, e)}
                onPaste={onPaste}
                onFocus={(e) => e.target.select()}
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                maxLength={i === 0 ? OTP_LENGTH : 1}
                aria-label={t('setup.otp.box', { n: i + 1 })}
                aria-invalid={!!error}
                disabled={expired}
                className="h-14 w-full min-w-0 rounded-xl border border-slate-300 bg-white text-center text-2xl font-bold text-slate-900 transition-colors focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:bg-slate-50"
              />
            ))}
          </div>
        </fieldset>
        <p className="flex items-center gap-1.5 text-sm text-slate-600" aria-live="polite">
          <Icon name="clock" className="h-4 w-4 shrink-0 text-slate-500" />
          {expired ? <span className="font-semibold text-red-700">{t('setup.otp.expired')}</span> : t('setup.otp.expiresIn', { time: mmss((setup.expiresAt ?? now) - now) })}
        </p>
        {error && <ErrorBox message={error} />}
        <button type="submit" disabled={busy || expired} className={`${btn.primary} w-full`}>
          {busy ? t('setup.otp.verifying') : t('setup.otp.verify')}
        </button>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={resend} disabled={busy || resendIn > 0} className={`${btn.secondary} flex-1 text-sm`}>
            {resendIn > 0 ? t('setup.otp.resendIn', { s: resendIn }) : t('setup.otp.resend')}
          </button>
          <button type="button" onClick={() => { setup.clear(); navigate('/setup/phone'); }} className={btn.link}>
            {t('setup.otp.changeNumber')}
          </button>
        </div>
      </form>
      </Card>
    </SetupShell>
  );
}

// ── Step 4: village and household ────────────────────────────────────────────
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

function InstallHint() {
  const { t } = useTranslation();
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);
  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); setEvt(e as BeforeInstallPromptEvent); };
    window.addEventListener('beforeinstallprompt', on);
    return () => window.removeEventListener('beforeinstallprompt', on);
  }, []);
  if (typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches) return null;
  return (
    <Card className="flex items-start gap-3 bg-slate-50 shadow-none">
      <IconTile name="download" />
      <div className="min-w-0 flex-1">
        <h2 className="break-words font-bold text-slate-900">{t('setup.install.title')}</h2>
        <p className="break-words text-sm text-slate-600">{t('setup.install.body')}</p>
        {evt ? (
          <button type="button" onClick={() => { void evt.prompt(); setEvt(null); }} className={`${btn.accent} mt-2`}>
            {t('setup.install.button')}
          </button>
        ) : (
          <p className="mt-1 break-words text-xs text-slate-600">{t('setup.install.manual')}</p>
        )}
      </div>
    </Card>
  );
}

const HOUSEHOLD_KEYS = ['fisherfolk', 'farmer', 'elderly', 'disability', 'pregnant', 'children'] as const;

export function C1Village() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const { actorKind, citizen, token, expiresAt, setCitizen } = useSession();
  const [village, setVillage] = useState<VillageDTO | null>(null);
  const [name, setName] = useState(citizen?.name ?? '');
  const [profile, setProfile] = useState<HouseholdProfile>(() => HouseholdSchema.parse(citizen?.profile ?? {}));
  const [error, setError] = useState<string | null>(null);
  const [villageError, setVillageError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  if (actorKind !== 'citizen' || !token) return <Navigate to="/setup/phone" replace />;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!village) {
      setVillageError(t('setup.village.required'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await request('citizenUpdate', {
        body: { name: name.trim() || undefined, villageId: village.id, lang, profile },
      });
      setCitizen(token!, expiresAt ?? Date.now(), updated);
      navigate('/home', { replace: true });
    } catch (err) {
      setError(errorMessage(err, t('common.offlineError')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SetupShell step={4} title={t('setup.village.title')} subtitle={t('setup.village.subtitle')}>
      <form onSubmit={save} noValidate className="space-y-5">
        <Card as="div" className="space-y-5">
          <VillagePicker value={village} onChange={(v) => { setVillage(v); setVillageError(undefined); }} error={villageError} />
          <div>
            <label htmlFor="cit-name" className="block text-sm font-semibold text-slate-900">{t('setup.village.nameLabel')}</label>
            <input id="cit-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className={inputCls} />
          </div>
        </Card>
        <Card as="div">
        <fieldset>
          <legend className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Icon name="user" className="h-5 w-5 shrink-0 text-teal-700" />
            {t('setup.village.householdTitle')}
          </legend>
          <p className="mt-1 break-words text-xs text-slate-600">{t('setup.village.householdHint')}</p>
          <div className="mt-3 grid gap-2">
            {HOUSEHOLD_KEYS.map((k) => (
              <label key={k} className="flex min-h-touch cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 transition-colors hover:border-teal-600 has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50">
                <input
                  type="checkbox"
                  checked={profile[k]}
                  onChange={(e) => setProfile((p) => ({ ...p, [k]: e.target.checked }))}
                  className="h-5 w-5 shrink-0 accent-teal-700"
                />
                <span className="min-w-0 break-words font-semibold text-slate-900">{t(`profile.${k}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        </Card>
        {error && <ErrorBox message={error} />}
        <button type="submit" disabled={busy} className={`${btn.primary} w-full`}>
          {busy ? t('setup.village.saving') : t('setup.village.save')}
        </button>
        <InstallHint />
      </form>
    </SetupShell>
  );
}
