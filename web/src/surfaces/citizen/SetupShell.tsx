import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { VillageDTO } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { btn, ErrorBox, IconTile } from '../../components/ui';
import { getDeviceId, useSession } from '../../state/session';
import { useLang } from '../../lib/useLang';
import { VillagePicker } from './VillagePicker';

/** Common frame for the four C1 steps: step count, title, body, and the always-visible guest SOS. */
export function SetupShell({ step, title, subtitle, children }: { step: number; title: string; subtitle?: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-5 pb-4">
      <header>
        <div className="flex items-center gap-3">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-teal-700">{t('setup.step', { n: step })}</p>
          <div className="flex flex-1 gap-1.5" aria-hidden="true">
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= step ? 'bg-teal-600' : 'bg-slate-200'}`} />
            ))}
          </div>
        </div>
        <h1 className="mt-3 break-words text-2xl font-bold leading-tight tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1.5 break-words text-sm leading-relaxed text-slate-600">{subtitle}</p>}
      </header>
      {children}
      <div className="border-t border-slate-200 pt-5">
        <GuestSos />
      </div>
    </div>
  );
}

/**
 * "Emergency SOS without login" — on every setup step. Asks only for the village (so help can be
 * routed), gets a device-bound guest token, and opens the SOS screen.
 */
export function GuestSos() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const setGuest = useSession((s) => s.setGuest);
  const [open, setOpen] = useState(false);
  const [village, setVillage] = useState<VillageDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    if (!village) {
      setError(t('setup.village.required'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await request('guest', { body: { deviceId: getDeviceId(), villageId: village.id, lang } });
      setGuest(res.token, res.expiresAt, village.id);
      navigate('/sos');
    } catch (e) {
      setError(errorMessage(e, t('common.offlineError')));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${btn.sos} w-full`}>
        <Icon name="sos" />
        {t('setup.guest.button')}
      </button>
    );
  }
  return (
    <section aria-labelledby="guest-title" className="space-y-3 rounded-2xl border border-red-200 bg-white p-4 shadow-sm ring-1 ring-inset ring-red-100">
      <div className="flex items-start gap-3">
        <IconTile name="sos" tone="red" />
        <h2 id="guest-title" className="min-w-0 flex-1 self-center break-words text-lg font-bold leading-snug text-red-700">{t('setup.guest.title')}</h2>
        <button type="button" onClick={() => setOpen(false)} className="-mr-2 -mt-1 inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600" aria-label={t('common.close')}>
          <Icon name="x" />
        </button>
      </div>
      <p className="break-words text-sm leading-relaxed text-slate-700">{t('setup.guest.body')}</p>
      <VillagePicker value={village} onChange={(v) => { setVillage(v); setError(null); }} />
      {error && <ErrorBox message={error} />}
      <button type="button" onClick={go} disabled={busy} className={`${btn.sos} w-full`}>
        {busy ? t('setup.guest.going') : t('setup.guest.go')}
      </button>
    </section>
  );
}
