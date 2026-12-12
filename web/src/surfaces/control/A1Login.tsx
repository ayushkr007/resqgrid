import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { DEMO_STAFF_ACCOUNTS, SEED, type StaffUser } from '@resqgrid/contracts';
import { isApiError, request } from '../../api/client';
import { isLive } from '../../api/live-switch';
import { DrillBanner } from '../../components/DrillBanner';
import { Icon } from '../../components/Icon';
import { LanguageToggle } from '../../components/LanguageToggle';
import { homePathFor, useSession } from '../../state/session';

const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

/**
 * MOCK ONLY: the demoSwitch fixture always returns the Collector. While that route is mocked,
 * give the returned user the chosen account's role and area so the quick switch visibly works.
 * Once demoSwitch is live, the real API returns the right user and this is skipped.
 */
function mockUserFor(identifier: string, user: StaffUser): StaffUser {
  const acc = DEMO_STAFF_ACCOUNTS.find((a) => a.identifier === identifier);
  if (!acc) return user;
  const area: Record<string, StaffUser['jurisdiction']> = {
    collector: { type: 'district', id: SEED.district, name: 'Puri' },
    deoc_officer: { type: 'district', id: SEED.district, name: 'Puri' },
    block_officer: { type: 'block', id: SEED.block, name: 'Brahmagiri' },
    volunteer: { type: 'village', id: SEED.villageA, name: 'Arakhakuda' },
    shelter_manager: { type: 'village', id: SEED.villageA, name: 'Arakhakuda' },
  };
  return { ...user, name: acc.name, role: acc.role, jurisdiction: area[acc.role] ?? user.jurisdiction };
}

/** A1 — staff login, with the demo quick switch when DEMO_MODE is on. */
export default function A1Login() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const setStaff = useSession((s) => s.setStaff);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finish = (token: string, expiresAt: number, user: StaffUser) => {
    setStaff(token, expiresAt, user);
    navigate(homePathFor({ actorKind: 'staff', staff: user, citizen: null, villageId: null }), { replace: true });
  };

  const fail = (e: unknown) => setError(isApiError(e) && e.code !== 'SERVER' ? e.message : t('login.errors.failed'));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError(t('login.errors.required'));
      return;
    }
    setBusy('form');
    try {
      const res = await request('login', { body: { identifier: identifier.trim(), password } });
      finish(res.token, res.expiresAt, res.user);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  async function quickSwitch(id: string) {
    setError(null);
    setBusy(id);
    try {
      const res = await request('demoSwitch', { body: { identifier: id } });
      const user = isLive('demoSwitch') ? res.user : mockUserFor(id, res.user);
      finish(res.token, res.expiresAt, user);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <DrillBanner />
      <header className="bg-navy text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <img src="/icons/icon.svg" alt="" className="h-9 w-9" />
          <div>
            <p className="font-display text-2xl leading-none tracking-wide">{t('app.name')}</p>
            <p className="text-xs text-[#B8C2DA]">{t('app.tagline')}</p>
          </div>
          <div className="ml-auto"><LanguageToggle /></div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-[minmax(0,1fr)] gap-6 px-4 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="rounded-2xl border border-line bg-white p-6" aria-labelledby="login-title">
          <h1 id="login-title" className="text-2xl font-bold">{t('login.title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('login.subtitle')}</p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="identifier" className="block text-sm font-semibold">{t('login.identifier')}</label>
              <input
                id="identifier"
                name="identifier"
                autoComplete="username"
                inputMode="email"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                aria-describedby="identifier-hint"
                className="mt-1 block min-h-touch w-full rounded-lg border border-line px-3 text-base focus:border-blue"
              />
              <p id="identifier-hint" className="mt-1 text-xs text-muted">{t('login.identifierHint')}</p>
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-semibold">{t('login.password')}</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 block min-h-touch w-full rounded-lg border border-line px-3 text-base focus:border-blue"
              />
            </div>
            {error && (
              <p role="alert" className="rounded-lg bg-[#FBDADA] px-3 py-2 text-sm font-semibold text-[#9B1C1C]">{error}</p>
            )}
            <button
              type="submit"
              disabled={busy !== null}
              className="inline-flex min-h-touch w-full items-center justify-center gap-2 rounded-xl bg-navy px-4 text-base font-semibold text-white disabled:opacity-60"
            >
              <Icon name="key" />
              {busy === 'form' ? t('login.submitting') : t('login.submit')}
            </button>
          </form>

          <Link to="/setup" className="mt-6 inline-flex min-h-touch items-center text-sm font-semibold text-blue underline">
            {t('login.citizenLink')}
          </Link>
        </section>

        {DEMO_MODE && (
          <section className="rounded-2xl border border-line bg-white p-6" aria-labelledby="quick-title">
            <h2 id="quick-title" className="text-lg font-bold">{t('login.quickSwitch')}</h2>
            <p className="mt-1 text-sm text-muted">{t('login.quickSwitchHint')}</p>
            <ul className="mt-4 space-y-2">
              {DEMO_STAFF_ACCOUNTS.map((a) => (
                <li key={a.identifier}>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => quickSwitch(a.identifier)}
                    className="flex min-h-touch w-full items-center gap-3 rounded-xl border border-line px-4 py-2 text-left hover:border-navy disabled:opacity-60"
                  >
                    <Icon name="user" className="h-5 w-5 text-muted" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{t(`user.role.${a.role}`)}</span>
                      <span className="block break-words text-xs text-muted">{a.label} · {a.identifier}</span>
                    </span>
                    {busy === a.identifier && <span className="text-xs text-muted">{t('login.submitting')}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
