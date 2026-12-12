import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HouseholdProfile as HouseholdSchema, type HouseholdProfile, type Lang, type VillageDTO } from '@resqgrid/contracts';
import { isApiError, request } from '../../api/client';
import { errorMessage } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { btn, Card, ErrorBox, inputCls } from '../../components/ui';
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
            className="flex min-h-[88px] items-center gap-4 rounded-2xl border-2 border-line bg-white px-5 text-left hover:border-navy focus-visible:border-navy"
          >
            <Icon name="globe" className="h-7 w-7 shrink-0 text-navy" />
            <span>
              <span className={`block text-2xl font-bold ${o.odia ? 'font-odia' : ''}`}>{o.label}</span>
              <span className="block text-sm text-muted">{t(o.hintKey)}</span>
            </span>
            <Icon name="chevronRight" className="ml-auto h-6 w-6 text-muted" />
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
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="phone" className="block text-sm font-semibold">{t('setup.phone.label')}</label>
          <div className="mt-1 flex items-stretch overflow-hidden rounded-lg border border-line bg-white focus-within:border-blue">
            <span className="flex items-center border-r border-line bg-bg px-3 font-semibold text-muted" aria-hidden="true">+91</span>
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
              className="min-h-touch w-full min-w-0 px-3 text-lg tracking-wider outline-none"
            />
          </div>
          <p id="phone-hint" className="mt-1 text-xs text-muted">{t('setup.phone.hint')}</p>
        </div>
        {error && <ErrorBox message={error} />}
        <button type="submit" disabled={busy} className={`${btn.primary} w-full`}>
          {busy ? t('setup.phone.sending') : t('setup.phone.send')}
        </button>
      </form>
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
        <div role="note" className="rounded-xl border-2 border-navy bg-yellow px-4 py-3 text-navy">
          <p className="text-lg font-bold tracking-wide">{t('setup.otp.demoBanner', { code: setup.demoOtp })}</p>
          <p className="text-xs font-semibold">{t('setup.otp.demoNote')}</p>
        </div>
      )}
      <form onSubmit={verify} noValidate className="space-y-4">
        <fieldset>
          <legend className="text-sm font-semibold">{t('setup.otp.label')}</legend>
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
                className="h-14 w-full min-w-0 rounded-lg border-2 border-line bg-white text-center text-2xl font-bold focus:border-navy disabled:bg-bg"
              />
            ))}
          </div>
        </fieldset>
        <p className="text-sm text-muted" aria-live="polite">
          {expired ? <span className="font-semibold text-[#9B1C1C]">{t('setup.otp.expired')}</span> : t('setup.otp.expiresIn', { time: mmss((setup.expiresAt ?? now) - now) })}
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
    <Card className="flex items-start gap-3 bg-[#F7F9FC]">
      <Icon name="download" className="mt-0.5 h-6 w-6 shrink-0 text-navy" />
      <div className="min-w-0 flex-1">
        <h2 className="font-bold">{t('setup.install.title')}</h2>
        <p className="text-sm text-muted">{t('setup.install.body')}</p>
        {evt ? (
          <button type="button" onClick={() => { void evt.prompt(); setEvt(null); }} className={`${btn.accent} mt-2`}>
            {t('setup.install.button')}
          </button>
        ) : (
          <p className="mt-1 text-xs text-muted">{t('setup.install.manual')}</p>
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
        <VillagePicker value={village} onChange={(v) => { setVillage(v); setVillageError(undefined); }} error={villageError} />
        <div>
          <label htmlFor="cit-name" className="block text-sm font-semibold">{t('setup.village.nameLabel')}</label>
          <input id="cit-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className={inputCls} />
        </div>
        <fieldset>
          <legend className="text-sm font-semibold">{t('setup.village.householdTitle')}</legend>
          <p className="text-xs text-muted">{t('setup.village.householdHint')}</p>
          <div className="mt-2 grid gap-2">
            {HOUSEHOLD_KEYS.map((k) => (
              <label key={k} className="flex min-h-touch cursor-pointer items-center gap-3 rounded-xl border border-line bg-white px-3">
                <input
                  type="checkbox"
                  checked={profile[k]}
                  onChange={(e) => setProfile((p) => ({ ...p, [k]: e.target.checked }))}
                  className="h-5 w-5 accent-[#0B1530]"
                />
                <span className="font-semibold">{t(`profile.${k}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {error && <ErrorBox message={error} />}
        <button type="submit" disabled={busy} className={`${btn.primary} w-full`}>
          {busy ? t('setup.village.saving') : t('setup.village.save')}
        </button>
        <InstallHint />
      </form>
    </SetupShell>
  );
}
