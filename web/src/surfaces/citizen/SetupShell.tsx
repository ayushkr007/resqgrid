import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { VillageDTO } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { btn, ErrorBox } from '../../components/ui';
import { getDeviceId, useSession } from '../../state/session';
import { useLang } from '../../lib/useLang';
import { VillagePicker } from './VillagePicker';

/** Common frame for the four C1 steps: step count, title, body, and the always-visible guest SOS. */
export function SetupShell({ step, title, subtitle, children }: { step: number; title: string; subtitle?: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-5 pb-4">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t('setup.step', { n: step })}</p>
        <h1 className="mt-1 text-2xl font-bold leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </header>
      {children}
      <GuestSos />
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
      <button type="button" onClick={() => setOpen(true)} className={`${btn.danger} w-full`}>
        <Icon name="sos" />
        {t('setup.guest.button')}
      </button>
    );
  }
  return (
    <section aria-labelledby="guest-title" className="space-y-3 rounded-2xl border-2 border-red bg-white p-4">
      <div className="flex items-start gap-2">
        <h2 id="guest-title" className="flex-1 text-lg font-bold text-red">{t('setup.guest.title')}</h2>
        <button type="button" onClick={() => setOpen(false)} className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-lg text-muted" aria-label={t('common.close')}>
          <Icon name="x" />
        </button>
      </div>
      <p className="text-sm">{t('setup.guest.body')}</p>
      <VillagePicker value={village} onChange={(v) => { setVillage(v); setError(null); }} />
      {error && <ErrorBox message={error} />}
      <button type="button" onClick={go} disabled={busy} className={`${btn.danger} w-full`}>
        {busy ? t('setup.guest.going') : t('setup.guest.go')}
      </button>
    </section>
  );
}
