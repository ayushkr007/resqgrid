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
import { BrandName, LogoMark } from '../../components/LogoMark';
import { btn } from '../../components/ui';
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

/** Landing-page header: logo + name (links to the public page), connection, language. No authenticated links. */
function PortalHeader() {
  const { t } = useTranslation();
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
        <Link to="/about" className="flex min-h-touch items-center gap-2 font-bold text-slate-900">
          <LogoMark className="h-9 w-9" />
          <BrandName className="text-base" />
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <ConnectivityChip tone="light" />
          <LanguageToggle tone="light" />
        </div>
      </div>
    </header>
  );
}

/** Demo cards: DEOC first (the main demo role), then the others. */
const DEMO_ORDER: Role[] = ['deoc_officer', 'collector', 'block_officer', 'volunteer', 'shelter_manager'];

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

  const demoAccounts = [...DEMO_STAFF_ACCOUNTS].sort((a, b) => DEMO_ORDER.indexOf(a.role) - DEMO_ORDER.indexOf(b.role));

  return (
    <div className="min-h-dvh bg-white text-slate-900">
      <PortalHeader />
      <DrillBanner />

      {/* Hero, as on the landing page: intro on the left, the sign-in card on the right. Phones: card first. */}
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(20,184,166,0.14),transparent_55%)]" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12 lg:pt-14">
          <div className="order-2 lg:order-1">
            <p className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.12em] text-teal-800 [&:lang(or)]:tracking-normal">
              <Icon name="key" className="h-4 w-4" /> {t('login.panelTitle')}
            </p>
            <p className="mt-5 text-4xl font-bold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl" aria-hidden="true">
              {t('login.title')}
            </p>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">{t('login.lead')}</p>
            <ul className="mt-6 space-y-3">
              {([['access', 'key'], ['role', 'user'], ['audit', 'list']] as const).map(([k, icon]) => (
                <li key={k} className="flex items-center gap-3 text-sm font-medium text-slate-700">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                    <Icon name={icon} className="h-5 w-5" />
                  </span>
                  {t(`login.panelPoints.${k}`)}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/setup" className={btn.secondary}>
                <Icon name="home" className="h-5 w-5" /> {t('login.citizenLink')}
              </Link>
              <Link to="/about" className={`${btn.text} justify-center whitespace-nowrap px-3 text-base`}>
                {t('login.aboutLink')} <Icon name="arrowRight" className="h-5 w-5" />
              </Link>
            </div>
          </div>

          <div className="relative order-1 lg:order-2">
            <div aria-hidden="true" className="absolute -right-6 -top-6 h-56 w-56 rounded-full bg-teal-200/50 blur-3xl" />
            <div aria-hidden="true" className="absolute -bottom-8 -left-6 h-44 w-44 rounded-full bg-emerald-200/50 blur-3xl" />
            <section aria-labelledby="login-title" className="relative mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-teal-900/10 sm:p-8">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                  <Icon name="lock" className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <h1 id="login-title" className="text-xl font-bold">{t('login.title')}</h1>
                  <p className="text-sm text-slate-600">{t('login.cardHeading')}</p>
                </div>
              </div>
              <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">{t('login.restricted')}</p>

              {sessionEnded && (
                <p role="status" className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
                  <Icon name="clock" className="mt-0.5 h-4 w-4 shrink-0" />
                  {t('login.sessionExpired')}
                </p>
              )}

              <form onSubmit={onSubmit} className="mt-5 space-y-4" noValidate>
                <div>
                  <label htmlFor="identifier" className="block text-sm font-semibold">{t('login.identifier')}</label>
                  <div className="relative mt-1">
                    <Icon name="user" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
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
                      className="block min-h-touch w-full rounded-xl border border-slate-300 bg-white pl-11 pr-3 text-base focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                    />
                  </div>
                  {DEMO_MODE && <p id="identifier-hint" className="mt-1 text-xs text-slate-600">{t('login.identifierHint')}</p>}
                </div>
                <div>
                  <label htmlFor="password" className="block text-sm font-semibold">{t('login.password')}</label>
                  <div className="relative mt-1">
                    <Icon name="lock" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      aria-invalid={error ? true : undefined}
                      className="block min-h-touch w-full rounded-xl border border-slate-300 bg-white pl-11 pr-14 text-base focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-pressed={showPassword}
                      aria-controls="password"
                      aria-label={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                      className="absolute inset-y-0 right-0 inline-flex min-w-touch items-center justify-center rounded-r-xl text-slate-500 hover:text-slate-900"
                    >
                      <Icon name={showPassword ? 'eyeOff' : 'eye'} className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                <div aria-live="assertive">
                  {error && (
                    <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{error}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy !== null}
                  className={`${btn.primary} ${btn.lg} w-full`}
                >
                  {busy === 'form' ? t('login.submitting') : t('login.submit')}
                  {busy !== 'form' && <Icon name="arrowRight" className="h-5 w-5" />}
                </button>
              </form>

              <p className="mt-4 text-center text-xs leading-relaxed text-slate-600">{t('login.forgot')}</p>
            </section>
          </div>
        </div>
      </section>

      {DEMO_MODE && (
        <section aria-labelledby="quick-title" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-teal-700 [&:lang(or)]:tracking-normal">{t('login.demoEyebrow')}</p>
            <h2 id="quick-title" className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{t('login.demoTitle')}</h2>
            <p id="quick-note" className="mt-2 text-base leading-relaxed text-slate-600">{t('login.demoNote')}</p>
          </div>
          <ul className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {demoAccounts.map((a) => {
              const lead = a.role === 'deoc_officer';
              return (
                <li key={a.identifier} className="min-w-0">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => quickSwitch(a.identifier)}
                    aria-describedby="quick-note"
                    className={`flex h-full w-full flex-col items-start rounded-2xl border bg-white p-5 text-left shadow-sm transition-shadow hover:shadow-md disabled:opacity-60 ${
                      lead ? 'border-teal-600 ring-2 ring-teal-600/20' : 'border-slate-200'
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                        <Icon name={ROLE_ICON[a.role]} className="h-6 w-6" />
                      </span>
                      {lead && <span className="whitespace-nowrap rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-semibold text-white">{t('login.startHere')}</span>}
                    </span>
                    <span className="mt-4 block text-base font-semibold leading-snug">{t(`user.role.${a.role}`)}</span>
                    <span className="mt-1 block text-sm text-slate-600">{a.label.split(' · ').slice(1).join(' · ') || a.label}</span>
                    <span className="mt-1 block break-all text-xs text-slate-500">{a.identifier}</span>
                    <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">
                      {busy === a.identifier ? t('login.submitting') : t('login.open')}
                      {busy !== a.identifier && <Icon name="arrowRight" className="h-4 w-4" />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-slate-600 sm:px-6">
          <p className="flex items-center gap-2 font-semibold text-slate-800"><LogoMark className="h-6 w-6" /> <BrandName className="text-xs" /></p>
          <p>{t('drill.banner')}</p>
        </div>
      </footer>
    </div>
  );
}
