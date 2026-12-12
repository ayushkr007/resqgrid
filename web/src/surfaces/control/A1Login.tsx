import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { DEMO_STAFF_ACCOUNTS, SEED, type Role, type StaffUser } from '@resqgrid/contracts';
import { isApiError, request } from '../../api/client';
import { isLive } from '../../api/live-switch';
import { ConnectivityChip } from '../../components/ConnectivityChip';
import { DrillBanner } from '../../components/DrillBanner';
import { Icon, type IconName } from '../../components/Icon';
import { LanguageToggle } from '../../components/LanguageToggle';
import { btn, inputCls } from '../../components/ui';
import { homePathFor, isControlRole, isFieldRole, useSession } from '../../state/session';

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

const ROLE_ICON: Record<Role, IconName> = {
  deoc_officer: 'dashboard',
  collector: 'megaphone',
  block_officer: 'pin',
  volunteer: 'tasks',
  shelter_manager: 'shelter',
};

/** After login, go back to the page that asked for it, if this account is allowed there. */
function returnPath(from: unknown, user: StaffUser): string | null {
  if (typeof from !== 'string' || from === '/control/login') return null;
  if (isControlRole(user.role) && (from === '/control' || from.startsWith('/control/'))) return from;
  if (isFieldRole(user.role) && (from === '/field' || from.startsWith('/field/'))) return from;
  return null;
}

/** The app's mark and name, used in the desktop panel and the phone header. */
function Brand() {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3">
      <img src="/icons/icon.svg" alt="" className="h-10 w-10 shrink-0" />
      <div className="min-w-0">
        <p className="font-display text-2xl leading-none tracking-wide text-white">{t('app.name')}</p>
        <p className="mt-0.5 text-xs text-[#B8C2DA]">{t('app.tagline')}</p>
      </div>
    </div>
  );
}

/** A1 — staff login, with the demo quick switch when DEMO_MODE is on. */
export default function A1Login() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const setStaff = useSession((s) => s.setStaff);
  const sessionEnded = useSession((s) => s.actorKind === 'staff' && s.expiresAt !== null && s.expiresAt <= Date.now());
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finish = (token: string, expiresAt: number, user: StaffUser) => {
    setStaff(token, expiresAt, user);
    const from = (location.state as { from?: unknown } | null)?.from;
    navigate(returnPath(from, user) ?? homePathFor({ actorKind: 'staff', staff: user, citizen: null, villageId: null }), { replace: true });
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
      fail(err); // the typed account ID and password stay in the form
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
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* Desktop: branded panel. No links: nothing here needs a login. */}
      <aside className="hidden bg-navy px-6 py-8 text-white lg:flex lg:flex-col">
        <Brand />
        <hr className="my-6 border-white/15" />
        <p className="text-lg font-semibold leading-snug">{t('login.panelTitle')}</p>
        <ul className="mt-5 space-y-4 text-sm leading-snug text-[#D5DCEC]">
          <li className="flex gap-2.5"><Icon name="key" className="mt-0.5 h-4 w-4 shrink-0 text-yellow" />{t('login.panelPoints.role')}</li>
          <li className="flex gap-2.5"><Icon name="swap" className="mt-0.5 h-4 w-4 shrink-0 text-yellow" />{t('login.panelPoints.route')}</li>
          <li className="flex gap-2.5"><Icon name="list" className="mt-0.5 h-4 w-4 shrink-0 text-yellow" />{t('login.panelPoints.audit')}</li>
        </ul>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        {/* Phone and tablet: compact brand bar instead of the panel. */}
        <header className="bg-navy px-4 py-3 lg:hidden">
          <Brand />
        </header>
        <DrillBanner />
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-white px-4 py-2 sm:px-6">
          <p className="hidden text-sm font-semibold text-ink sm:block lg:invisible">{t('login.panelTitle')}</p>
          <div className="flex flex-1 flex-wrap items-center justify-between gap-3 sm:flex-none sm:justify-end">
            <ConnectivityChip tone="light" />
            <LanguageToggle tone="light" />
          </div>
        </div>

        <main className="flex-1 px-4 py-8 sm:px-6 lg:py-12">
          <section aria-labelledby="login-title" className="mx-auto w-full max-w-md rounded-2xl border border-line bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-col items-center text-center">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-navy text-yellow">
                <Icon name="user" className="h-6 w-6" />
              </span>
              <h1 id="login-title" className="mt-3 text-2xl font-bold">{t('login.title')}</h1>
              <p className="mt-1 text-sm text-muted">{t('login.cardIntro')}</p>
            </div>

            {sessionEnded && (
              <p role="status" className="mt-5 flex items-start gap-2 rounded-lg bg-[#FFF1C2] px-3 py-2 text-sm font-semibold text-[#7A4F00]">
                <Icon name="clock" className="mt-0.5 h-4 w-4 shrink-0" />
                {t('login.sessionExpired')}
              </p>
            )}

            <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
              <div>
                <label htmlFor="identifier" className="block text-sm font-semibold">{t('login.identifier')}</label>
                <input
                  id="identifier"
                  name="identifier"
                  autoComplete="username"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  aria-describedby={DEMO_MODE ? 'identifier-hint' : undefined}
                  aria-invalid={error ? true : undefined}
                  className={inputCls}
                />
                {DEMO_MODE && <p id="identifier-hint" className="mt-1 text-xs text-muted">{t('login.identifierHint')}</p>}
              </div>
              <div>
                <label htmlFor="password" className="block text-sm font-semibold">{t('login.password')}</label>
                <div className="relative mt-1">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={error ? true : undefined}
                    className={`${inputCls} mt-0 pr-14`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-pressed={showPassword}
                    aria-controls="password"
                    aria-label={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                    className="absolute inset-y-0 right-0 inline-flex min-w-touch items-center justify-center rounded-r-lg text-muted hover:text-ink"
                  >
                    <Icon name={showPassword ? 'eyeOff' : 'eye'} className="h-5 w-5" />
                  </button>
                </div>
              </div>

              <div aria-live="assertive">
                {error && (
                  <p role="alert" className="rounded-lg bg-[#FBDADA] px-3 py-2 text-sm font-semibold text-[#9B1C1C]">{error}</p>
                )}
              </div>

              <button type="submit" disabled={busy !== null} className={`${btn.accent} w-full`}>
                <Icon name="key" />
                {busy === 'form' ? t('login.submitting') : t('login.submit')}
              </button>
            </form>

            <p className="mt-4 text-center text-xs leading-relaxed text-muted">{t('login.forgot')}</p>
            <div className="mt-4 border-t border-line pt-2 text-center">
              <Link to="/setup" className={`${btn.link} justify-center`}>{t('login.citizenLink')}</Link>
            </div>
          </section>

          {DEMO_MODE && (
            <section aria-labelledby="quick-title" className="mx-auto mt-10 w-full max-w-6xl border-t border-line pt-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="quick-title" className="text-lg font-bold">{t('login.demoTitle')}</h2>
                <span className="rounded-full bg-yellow px-3 py-1 text-xs font-bold text-navy">{t('login.demoBadge')}</span>
              </div>
              <ul className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-5">
                {DEMO_STAFF_ACCOUNTS.map((a) => (
                  <li key={a.identifier} className="min-w-0">
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => quickSwitch(a.identifier)}
                      aria-describedby="quick-note"
                      className="flex min-h-touch w-full items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 text-left hover:border-navy focus-visible:border-navy disabled:opacity-60"
                    >
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-bg text-navy">
                        <Icon name={ROLE_ICON[a.role]} className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold leading-snug">{t(`user.role.${a.role}`)}</span>
                        <span className="block break-words text-xs text-muted">{a.label.split(' · ').slice(1).join(' · ') || a.label} · {a.identifier}</span>
                        {busy === a.identifier && <span className="block text-xs font-semibold text-navy">{t('login.submitting')}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p id="quick-note" className="mt-3 text-sm text-muted">{t('login.demoNote')}</p>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
