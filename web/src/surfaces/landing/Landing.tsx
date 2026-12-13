import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { BrandName } from '../../components/LogoMark';
import { btn } from '../../components/ui';
import { CoastArt, LIcon, LogoMark, type LIconName } from './LandingArt';

/**
 * Public landing page (shown at "/" to visitors without a session, and always at "/about").
 * English only for now. All numbers in previews are SAMPLE data from a simulated drill.
 * Real entry points: citizen app = /setup, field + control room login = /control/login.
 */

const NAV = [
  { href: '#preview', label: 'Product' },
  { href: '#how-it-works', label: 'How It Works' },
  { href: '#roles', label: 'Roles' },
  { href: '#features', label: 'Solutions' },
  { href: '#resources', label: 'Resources' },
];

// Buttons: the product-wide system from components/ui (primary, secondary, text).
const btnPrimary = btn.primary;
const btnSecondary = btn.secondary;

function Eyebrow({ children, tone = 'teal' }: { children: ReactNode; tone?: 'teal' | 'light' }) {
  return (
    <p className={`text-xs font-bold uppercase tracking-[0.14em] ${tone === 'teal' ? 'text-teal-700' : 'text-teal-200'}`}>{children}</p>
  );
}

function SectionHead({ eyebrow, title, body, center = false }: { eyebrow: string; title: string; body?: string; center?: boolean }) {
  return (
    <div className={center ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{title}</h2>
      {body ? <p className="mt-3 text-base leading-relaxed text-slate-600 sm:text-lg">{body}</p> : null}
    </div>
  );
}

function IconBadge({ name, tone = 'teal' }: { name: LIconName; tone?: 'teal' | 'orange' | 'red' }) {
  const cls = { teal: 'bg-teal-50 text-teal-700', orange: 'bg-orange-50 text-orange-700', red: 'bg-red-50 text-red-700' }[tone];
  return (
    <span className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${cls}`}>
      <LIcon name={name} className="h-6 w-6" />
    </span>
  );
}

// ---- Header ------------------------------------------------------------------------------

function Header() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2 sm:px-6">
        <a href="#top" className="flex min-h-[44px] items-center gap-2 font-bold text-slate-900" aria-label="ResQGrid, back to top">
          <LogoMark className="h-9 w-9" />
          <BrandName className="text-base" />
        </a>
        <nav aria-label="Page sections" className="hidden items-center gap-1 md:flex">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900">
              {n.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link to="/control/login" className={`${btn.text} hidden px-3 sm:inline-flex`}>
            Sign In
          </Link>
          <a href="#roles" className={`${btn.primary} hidden min-h-[44px] px-4 text-sm sm:inline-flex`}>
            Get Started <LIcon name="arrowRight" className="h-4 w-4" />
          </a>
          <button
            type="button"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-800 hover:bg-slate-100 md:hidden"
            aria-expanded={open}
            aria-controls="lp-mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((v) => !v)}
          >
            <LIcon name={open ? 'x' : 'menu'} className="h-6 w-6" />
          </button>
        </div>
      </div>
      {open ? (
        <nav id="lp-mobile-nav" aria-label="Page sections" className="border-t border-slate-200 bg-white px-4 pb-3 md:hidden">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} onClick={() => setOpen(false)} className="flex min-h-[48px] items-center border-b border-slate-100 text-base font-medium text-slate-800">
              {n.label}
            </a>
          ))}
          <Link to="/control/login" className="flex min-h-[48px] items-center text-base font-semibold text-teal-800">Sign In</Link>
        </nav>
      ) : null}
    </header>
  );
}

// ---- Hero --------------------------------------------------------------------------------

/**
 * Hero showcase: a laptop with the REAL DEOC dashboard and a phone with the REAL citizen home.
 * Both images are screenshots of this app (demo data, simulated drill), captured from the running build;
 * the devices, shadows and background are drawn in CSS so the screens stay sharp at every size.
 */
function HeroPreview() {
  return (
    <figure className="relative">
      {/* Background: light mint panel with soft teal/emerald glows and a faint coastline. */}
      <div aria-hidden="true" className="absolute -inset-x-4 -inset-y-6 overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-teal-50 via-white to-emerald-50 sm:-inset-x-8">
        <div className="absolute -right-20 -top-24 h-80 w-80 rounded-full bg-teal-200/50 blur-3xl" />
        <div className="absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-emerald-200/50 blur-3xl" />
        <svg className="absolute inset-x-0 bottom-0 h-1/3 w-full text-teal-600/10" viewBox="0 0 600 120" preserveAspectRatio="none">
          <path d="M0 70 Q75 50 150 68 T300 66 T450 70 T600 64 V120 H0Z" fill="currentColor" />
          <path d="M0 92 Q90 78 180 92 T360 90 T600 88 V120 H0Z" fill="currentColor" />
        </svg>
        <svg className="absolute right-[8%] top-[10%] h-16 w-16 text-teal-700/10" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
          <path d="M32 6a26 26 0 0126 26M32 58A26 26 0 016 32M22 22a14 14 0 0120 0M42 42a14 14 0 01-20 0" />
        </svg>
      </div>

      <div className="relative pb-[9%] pr-[12%] pt-2">
        {/* Laptop */}
        <div className="relative">
          <div className="rounded-t-[1.1rem] bg-slate-900 p-[1.6%] pb-[2.2%] shadow-[0_30px_60px_-20px_rgba(16,42,67,0.45)] ring-1 ring-slate-700">
            <div className="mb-[1%] flex justify-center" aria-hidden="true"><span className="h-1.5 w-1.5 rounded-full bg-slate-600" /></div>
            <div className="relative aspect-[16/10] overflow-hidden rounded-[0.35rem] bg-white">
              <img
                src="/landing/hero-dashboard.jpg"
                alt="ResQGrid control room: the DEOC dashboard with the published Cyclone Daya drill alert, five measures (villages acknowledged, open SOS requests, median time to assign, shelters verified, requests resolved), the map and the live SOS queue with a critical medical request and an evacuation request."
                width={1600} height={1000} decoding="async" fetchPriority="high"
                className="block h-full w-full object-cover object-top"
              />
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-transparent to-white/15" />
            </div>
          </div>
          <div aria-hidden="true" className="relative -mx-[6%] h-3 rounded-b-2xl bg-gradient-to-b from-slate-200 to-slate-400 shadow-[0_18px_30px_-12px_rgba(16,42,67,0.5)] sm:h-4">
            <span className="absolute left-1/2 top-0 h-1.5 w-[16%] -translate-x-1/2 rounded-b-md bg-slate-400/80" />
          </div>
        </div>

        {/* Phone, overlapping the laptop on the right */}
        <div className="absolute bottom-0 right-0 w-[27%] min-w-[96px]">
          <div className="relative rounded-[1.6rem] bg-slate-900 p-[4.5%] shadow-[0_28px_50px_-14px_rgba(16,42,67,0.55)] ring-1 ring-slate-700">
            <span aria-hidden="true" className="absolute left-1/2 top-[2.2%] z-10 h-[2.2%] w-[28%] -translate-x-1/2 rounded-full bg-slate-900" />
            <div className="relative aspect-[390/844] overflow-hidden rounded-[1.25rem] bg-white">
              <img
                src="/landing/hero-citizen-home.jpg"
                alt="ResQGrid citizen app home on a phone: the Cyclone Daya drill alert with the I have received this button, household guidance with Listen, the SOS Need help button and the Home, Guidance, Shelters and My requests tabs."
                width={640} height={1385} decoding="async"
                className="block h-full w-full object-cover object-top"
              />
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-transparent to-white/15" />
            </div>
          </div>
        </div>
      </div>

      <figcaption className="relative mt-5 text-center text-xs text-slate-600">
        Real screens from the ResQGrid prototype: the DEOC dashboard and the citizen app. Demo data from a simulated drill.
      </figcaption>
    </figure>
  );
}

function Hero() {
  const caps: { icon: LIconName; label: string }[] = [
    { icon: 'bell', label: 'Real-time Alerts' },
    { icon: 'wifiOff', label: 'Offline-first SOS' },
    { icon: 'users', label: 'Multi-Agency Coordination' },
  ];
  return (
    <section id="top" className="relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(20,184,166,0.14),transparent_55%)]" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.2fr)] lg:pt-16">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.12em] text-teal-800">
            <LIcon name="layers" className="h-4 w-4" /> Odisha disaster response platform
          </p>
          <h1 className="mt-5 text-4xl font-bold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl lg:text-[3.4rem]">
            ResQGrid: <br className="hidden sm:block" />
            Toofan Ready <span className="text-teal-700">Odisha</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">
            A unified disaster response and coordination platform that connects citizens, field teams, shelters and control rooms through one connected system.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <a href="#roles" className={btnPrimary}>Get Started <LIcon name="arrowRight" className="h-5 w-5" /></a>
            <a href="#how-it-works" className={btnSecondary}><LIcon name="play" className="h-4 w-4" /> See How It Works</a>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-3" aria-label="Key capabilities">
            {caps.map((c) => (
              <li key={c.label} className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <LIcon name={c.icon} className="h-5 w-5 text-teal-700" /> {c.label}
              </li>
            ))}
          </ul>
        </div>
        <HeroPreview />
      </div>
    </section>
  );
}

// ---- Key capabilities -------------------------------------------------------------------

function Capabilities() {
  const items: { icon: LIconName; title: string; body: string }[] = [
    { icon: 'bell', title: 'Early and Accurate Alerts', body: 'Timely, approved cyclone and hazard warnings for vulnerable communities, in Odia and English.' },
    { icon: 'connect', title: 'Connected Response', body: 'Citizens, volunteers and authorities share one coordination platform.' },
    { icon: 'shield', title: 'Safer Communities', body: 'Clear shelter readiness and visibility of essential supplies.' },
    { icon: 'layers', title: 'Built for Extreme Conditions', body: 'Essential features keep working offline, and pending information syncs when the network returns.' },
  ];
  return (
    <section aria-label="Key capabilities" className="mx-auto max-w-6xl px-4 sm:px-6">
      <ul className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-slate-100 lg:p-6">
        {items.map((i) => (
          <li key={i.title} className="flex gap-3 lg:px-4 lg:first:pl-0">
            <IconBadge name={i.icon} />
            <div>
              <h3 className="font-semibold text-slate-900">{i.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{i.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---- Stakeholders -----------------------------------------------------------------------

function Stakeholders() {
  const people: { icon: LIconName; name: string; note: string }[] = [
    { icon: 'building', name: 'DEOC', note: 'District Emergency Operations Centre' },
    { icon: 'users', name: 'VDMC', note: 'Village Disaster Management Committees' },
    { icon: 'heart', name: 'Field volunteers', note: 'On-ground help and assisted sign-up' },
    { icon: 'home', name: 'Shelter managers', note: 'Occupancy, supplies and readiness' },
    { icon: 'phone', name: 'Citizens', note: 'Alerts, guidance and SOS on their phone' },
    { icon: 'shield', name: 'District authorities', note: 'DEO approval and situation reports' },
  ];
  return (
    <section aria-labelledby="lp-stake" className="mx-auto mt-12 max-w-6xl px-4 sm:px-6">
      <div className="rounded-2xl bg-slate-50 p-5 ring-1 ring-slate-200 sm:p-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h2 id="lp-stake" className="text-lg font-bold text-slate-900">Designed for everyone in the response chain</h2>
          <p className="text-sm text-slate-600">One shared platform, so every role sees the same picture.</p>
        </div>
        <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {people.map((p) => (
            <li key={p.name} className="flex items-start gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-teal-700 ring-1 ring-slate-200"><LIcon name={p.icon} /></span>
              <div>
                <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                <p className="text-xs leading-snug text-slate-600">{p.note}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ---- The challenge + Our solution (one soft band so the two read as one story) ----------

function Challenge() {
  const problems: { icon: LIconName; text: string }[] = [
    { icon: 'signal', text: 'Communication breakdowns during extreme weather' },
    { icon: 'users', text: 'Limited real-time coordination between multiple agencies' },
    { icon: 'home', text: 'Scattered and outdated shelter and resource information' },
  ];
  return (
    <section aria-labelledby="lp-challenge" className="mx-auto max-w-6xl px-4 sm:px-6">
      <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)] lg:gap-12">
        <div className="relative">
          <div aria-hidden="true" className="absolute -inset-3 rounded-[2.25rem] bg-gradient-to-br from-teal-100 via-teal-50 to-emerald-100" />
          <div className="relative overflow-hidden rounded-[2rem] shadow-xl shadow-slate-900/15 ring-1 ring-white/60">
            <CoastArt className="block h-auto w-full" />
            <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-900/25 via-transparent to-transparent" />
          </div>
        </div>
        <div>
          <Eyebrow>The challenge</Eyebrow>
          <h2 id="lp-challenge" className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-[2.1rem]">Odisha&rsquo;s Coastal Cyclone Risk</h2>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-600">
            Frequent cyclones and extreme weather events disrupt lives, infrastructure and essential services across coastal Odisha. Effective disaster response requires timely information, coordinated teams and reliable access to resources.
          </p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-3">
            {problems.map((p) => (
              <li key={p.text} className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-col sm:gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700 ring-1 ring-red-100">
                  <LIcon name={p.icon} className="h-5 w-5" />
                </span>
                <span className="text-sm font-semibold leading-snug text-slate-800">{p.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Features() {
  const features: { icon: LIconName; title: string; points: string[] }[] = [
    { icon: 'bell', title: 'Early Warning and Alerts', points: ['Create alerts; the DEO approves before publishing', 'Safety guidance in Odia and English, read aloud', 'Reaches citizens in the target villages', 'Village-level acknowledgement tracking'] },
    { icon: 'sos', title: 'SOS and Offline-first Requests', points: ['Citizens send emergency requests', 'Saved on the phone when offline', 'Sent automatically when the network returns', 'Status tracked until help arrives'] },
    { icon: 'home', title: 'Shelter Management', points: ['Find the nearest shelter', 'Capacity and current occupancy', 'Ready, Filling, Full or Stale status', 'Facilities and supply levels'] },
    { icon: 'box', title: 'Resource Tracking', points: ['Water, food and medical stock per shelter', 'Shelters list what they need', 'Low and out-of-stock items stand out', 'Helps officers decide where to send relief'] },
    { icon: 'users', title: 'Multi-Agency Coordination', points: ['DEOC, volunteers and field teams on one platform', 'Verify and assign each request', 'Track field progress step by step', 'Escalate requests that are not moving'] },
    { icon: 'chart', title: 'Live Situation Dashboard', points: ['Map of villages, shelters and SOS', 'Incoming SOS queue by urgency', 'Shelter availability at a glance', 'Acknowledgement and resolution measures'] },
  ];
  return (
    <section id="features" aria-labelledby="lp-features" className="mx-auto max-w-6xl scroll-mt-20 px-4 sm:px-6">
      <div className="mx-auto max-w-4xl text-center">
        <Eyebrow>Our solution</Eyebrow>
        <h2 id="lp-features" className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-[2.1rem]">A Unified, Resilient Response Platform</h2>
        <p className="mx-auto mt-3 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
          ResQGrid brings alerts, people, resources and agencies together on one digital platform, designed for cyclone preparedness, coordinated response and recovery.
        </p>
      </div>
      <ul className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <li key={f.title} className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-md motion-reduce:hover:translate-y-0">
            <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-teal-600 to-emerald-500 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-100">
                <LIcon name={f.icon} className="h-5 w-5" />
              </span>
              <h3 className="text-base font-semibold leading-snug text-slate-900">{f.title}</h3>
            </div>
            <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-4">
              {f.points.map((pt) => (
                <li key={pt} className="flex gap-2 text-sm leading-snug text-slate-600">
                  <LIcon name="checkCircle" className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" /> {pt}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Challenge and Solution share one soft band (white → mint → white) so they flow into each other. */
function ChallengeAndSolution() {
  return (
    <div className="mt-16 bg-gradient-to-b from-white via-teal-50/50 to-white pb-4 pt-14 sm:mt-20 sm:pb-6 sm:pt-16">
      <Challenge />
      <div aria-hidden="true" className="mx-auto my-12 h-px max-w-6xl bg-gradient-to-r from-transparent via-teal-200 to-transparent sm:my-14" />
      <Features />
    </div>
  );
}

// ---- How it works -----------------------------------------------------------------------

function HowItWorks() {
  const steps: { n: string; icon: LIconName; title: string; body: string }[] = [
    { n: '01', icon: 'radar', title: 'Detect', body: 'Officers take the cyclone warning from trusted official sources and record its source and issue time.' },
    { n: '02', icon: 'bell', title: 'Alert', body: 'After the DEO approves, at-risk villages are notified and every acknowledgement is counted.' },
    { n: '03', icon: 'route', title: 'Coordinate', body: 'SOS requests are verified, routed to volunteers and tracked alongside shelters and supplies.' },
    { n: '04', icon: 'checkCircle', title: 'Respond', body: 'Field teams update each task until it is resolved, and the situation report is one click.' },
  ];
  return (
    <section id="how-it-works" aria-labelledby="lp-how" className="mx-auto mt-24 max-w-6xl scroll-mt-20 px-4 sm:px-6">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,2.2fr)] lg:items-center">
        <div>
          <Eyebrow>How it works</Eyebrow>
          <h2 id="lp-how" className="mt-2 text-3xl font-bold tracking-tight text-slate-900">From Alert to Action in 4 Simple Steps</h2>
          <p className="mt-3 leading-relaxed text-slate-600">
            Every stage is connected through a shared response workflow, helping authorities move from information to coordinated on-ground action.
          </p>
        </div>
        <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.n} className="relative rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="rounded-lg bg-teal-700 px-2 py-0.5 text-xs font-bold text-white">{s.n}</span>
                <LIcon name={s.icon} className="h-7 w-7 text-teal-700" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-slate-900">{s.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{s.body}</p>
              {i < steps.length - 1 ? (
                <span aria-hidden="true" className="absolute -right-4 top-1/2 z-10 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white text-teal-700 ring-1 ring-slate-200 xl:inline-flex">
                  <LIcon name="arrowRight" className="h-4 w-4" />
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      </div>
      <p className="mt-6 rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-900">
        <strong>The full chain:</strong> Alert → Inform → Acknowledge → Request Help → Assign → Respond → Resolve → Report.
      </p>
    </section>
  );
}

// ---- Roles ------------------------------------------------------------------------------

function Roles() {
  const roles: { icon: LIconName; title: string; who: string; points: string[]; cta: string; to: string; tint: string }[] = [
    {
      icon: 'building', title: 'Admin / Control Room', who: 'For DEOC operators, Block officers and the DEO (District Emergency Officer).', tint: 'bg-teal-50 ring-teal-100',
      points: ['Monitor the disaster situation', 'Create, review, approve and publish alerts', 'Verify and prioritise SOS requests', 'Assign volunteers', 'Monitor shelters and supplies', 'Generate Situation Reports (SITREPs)'],
      cta: 'Control Room Access', to: '/control/login',
    },
    {
      icon: 'heart', title: 'On-Site Support / Field Teams', who: 'For volunteers, VDMC members and shelter managers.', tint: 'bg-amber-50 ring-amber-100',
      points: ['View assigned tasks', 'Accept and update assignments', 'Mark On the way, Reached and Resolved', 'Add an outcome note', 'Update shelter occupancy and supplies', 'Sign up and help residents without a smartphone'],
      cta: 'Field Team Access', to: '/control/login',
    },
    {
      icon: 'phone', title: 'Public / Citizen', who: 'For residents of cyclone-prone villages.', tint: 'bg-sky-50 ring-sky-100',
      points: ['See published alerts', 'Read or listen to safety guidance', 'Find nearby shelters', 'Send an emergency SOS, even without login', 'Track your requests', 'Keep key information with weak or no network'],
      cta: 'Access Citizen App', to: '/setup',
    },
  ];
  return (
    <section id="roles" aria-labelledby="lp-roles" className="mx-auto mt-24 max-w-6xl scroll-mt-20 px-4 sm:px-6">
      <SectionHead eyebrow="User roles" title="Built for Every Stakeholder" body="Role-based access ensures that every stakeholder gets the right tools and information for their responsibilities." />
      <ul className="mt-10 grid gap-5 lg:grid-cols-3">
        {roles.map((r) => (
          <li key={r.title} className={`flex flex-col rounded-2xl p-6 ring-1 ${r.tint}`}>
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white text-teal-700 shadow-sm"><LIcon name={r.icon} className="h-6 w-6" /></span>
            <h3 className="mt-4 text-xl font-semibold text-slate-900">{r.title}</h3>
            <p className="mt-1 text-sm text-slate-600">{r.who}</p>
            <ul className="mt-4 flex-1 space-y-2">
              {r.points.map((pt) => (
                <li key={pt} className="flex gap-2 text-sm text-slate-700">
                  <LIcon name="checkCircle" className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" /> {pt}
                </li>
              ))}
            </ul>
            <Link to={r.to} className={`${btnPrimary} mt-6 w-full`}>
              {r.cta} <LIcon name="arrowRight" className="h-5 w-5" />
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-slate-600">Field teams and the control room use the same staff sign-in; each account opens its own tools.</p>
    </section>
  );
}

// ---- Product preview --------------------------------------------------------------------

function Preview() {
  const benefits = ['Live map of villages, shelters and SOS', 'Real-time SOS and response tracking', 'Shelter, supply and field-team management'];
  return (
    <section id="preview" aria-labelledby="lp-preview" className="mt-24 scroll-mt-20 bg-gradient-to-b from-white via-teal-50/60 to-white py-16">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <figure>
          {/* Laptop mockup: screen in a dark bezel, then the base. */}
          <div className="mx-auto max-w-[680px]">
            <div className="rounded-t-2xl border border-slate-300 bg-slate-900 p-2.5 pb-3 shadow-2xl shadow-slate-900/20 sm:p-3">
              <div className="mb-2 flex items-center justify-center" aria-hidden="true"><span className="h-1.5 w-1.5 rounded-full bg-slate-600" /></div>
              <div className="aspect-[1400/1000] overflow-hidden rounded-md bg-white">
                <img
                  src="/landing/control-dashboard.jpg"
                  alt="The ResQGrid control-room dashboard: an active simulated cyclone alert, five measures (villages acknowledged, open SOS, median time to assign, shelters verified, requests resolved), a map of villages and shelters, and the live SOS queue."
                  className="h-full w-full object-cover object-top"
                  loading="lazy" decoding="async" width={1400} height={1729}
                />
              </div>
            </div>
            <div aria-hidden="true" className="relative mx-[-4%] h-4 rounded-b-xl bg-gradient-to-b from-slate-300 to-slate-400 shadow-lg">
              <span className="absolute left-1/2 top-0 h-1.5 w-24 -translate-x-1/2 rounded-b-md bg-slate-500/60" />
            </div>
          </div>
          <figcaption className="mt-4 text-center text-xs text-slate-600">Real screen from the ResQGrid prototype, showing demo data from a simulated drill.</figcaption>
        </figure>
        <div>
          <Eyebrow>Product preview</Eyebrow>
          <h2 id="lp-preview" className="mt-2 text-3xl font-bold tracking-tight text-slate-900">A Closer Look at ResQGrid</h2>
          <p className="mt-3 leading-relaxed text-slate-600">A real-time, map-powered platform to monitor alerts, requests, shelters and on-ground operations, all in one place.</p>
          <ul className="mt-6 space-y-3">
            {benefits.map((b) => (
              <li key={b} className="flex items-center gap-3 font-medium text-slate-800">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-teal-700 text-white"><LIcon name="checkCircle" className="h-4 w-4" /></span>
                {b}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

// ---- Offline-first ----------------------------------------------------------------------

function Offline() {
  const steps = [
    'A citizen submits an SOS request.',
    'The phone stores the request locally.',
    'It appears as Pending Sync.',
    'Internet connectivity returns.',
    'ResQGrid sends the pending request automatically.',
    'The control room receives it for verification and assignment.',
  ];
  const chips: { icon: LIconName; label: string }[] = [
    { icon: 'wifiOff', label: 'Offline app access' },
    { icon: 'database', label: 'IndexedDB SOS outbox' },
    { icon: 'lock', label: 'Requests kept on the phone' },
    { icon: 'sync', label: 'Automatic sync when online' },
    { icon: 'signal', label: 'Visible Pending Sync status' },
    { icon: 'clipboard', label: 'Cached guidance and shelters' },
  ];
  return (
    <section id="offline" aria-labelledby="lp-offline" className="scroll-mt-16 bg-slate-900 py-20 text-white">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-3xl">
          <Eyebrow tone="light">Offline-first by design</Eyebrow>
          <h2 id="lp-offline" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Disaster Response Shouldn&rsquo;t Stop When the Network Does.</h2>
          <p className="mt-4 text-lg leading-relaxed text-teal-50/90">
            During disasters, internet connectivity can become unreliable. ResQGrid is designed to preserve essential functionality, allowing users to access selected information and save emergency requests locally until connectivity becomes available again.
          </p>
        </div>
        <div className="mt-12 grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <ol className="relative ml-5 space-y-5 border-l-2 border-teal-400/40 pl-8">
            {steps.map((s, i) => (
              <li key={s} className="relative">
                <span className={`absolute -left-[3.05rem] flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ring-4 ring-slate-900 ${i === 2 ? 'bg-amber-300 text-amber-950' : i === 3 ? 'bg-emerald-300 text-emerald-950' : 'bg-teal-300 text-teal-950'}`}>{i + 1}</span>
                <p className="pt-1.5 text-base text-white">{s}</p>
              </li>
            ))}
          </ol>
          <div className="flex items-start justify-center gap-4 sm:gap-6">
            <figure className="w-[44%] max-w-[210px]">
              <div className="overflow-hidden rounded-[1.6rem] border-[6px] border-slate-900 bg-slate-900 shadow-2xl">
                <img src="/landing/phone-pending-sync.jpg" alt="Phone in airplane mode: My requests shows a Medical SOS for 2 people marked Pending Sync, saved on this phone." className="block h-auto w-full" loading="lazy" decoding="async" width={540} height={1110} />
              </div>
              <figcaption className="mt-2 text-center text-xs text-teal-100">No network: Pending Sync</figcaption>
            </figure>
            <span aria-hidden="true" className="mt-32 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-300 text-teal-950"><LIcon name="arrowRight" className="h-5 w-5" /></span>
            <figure className="w-[44%] max-w-[210px]">
              <div className="overflow-hidden rounded-[1.6rem] border-[6px] border-slate-900 bg-slate-900 shadow-2xl">
                <img src="/landing/phone-resolved.jpg" alt="Back online: the same request shows every step, received, verified, assigned, help on the way and resolved, with times." className="block h-auto w-full" loading="lazy" decoding="async" width={540} height={1153} />
              </div>
              <figcaption className="mt-2 text-center text-xs text-teal-100">Back online: tracked to Resolved</figcaption>
            </figure>
          </div>
        </div>
        <ul className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {chips.map((c) => (
            <li key={c.label} className="flex items-center gap-3 rounded-xl bg-white/5 px-4 py-3 ring-1 ring-white/10">
              <LIcon name={c.icon} className="h-5 w-5 text-teal-300" /> <span className="text-sm font-medium">{c.label}</span>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-3xl text-sm text-teal-50/80">
          A phone with no connection at all cannot reach the control room. ResQGrid keeps the request safely on the phone and sends it as soon as any connection returns. It is never shown as received until the control room confirms it.
        </p>
      </div>
    </section>
  );
}

// ---- Impact -----------------------------------------------------------------------------

function Impact() {
  const items: { icon: LIconName; big: string; label: string; body: string }[] = [
    { icon: 'users', big: 'Every phone', label: 'People Reachable', body: 'Works on basic Android phones, with volunteer sign-up for people without one.' },
    { icon: 'home', big: 'Every shelter', label: 'Shelters Digitised', body: 'Occupancy, supplies and last-checked time in one place.' },
    { icon: 'sync', big: 'One queue', label: 'Faster Coordination', body: 'From SOS to resolution, with time-to-assign measured as it happens.' },
    { icon: 'shield', big: 'Every household', label: 'Community Preparedness', body: 'Odia guidance tailored to elderly people, fisherfolk and families.' },
  ];
  return (
    <section aria-labelledby="lp-impact" className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
      <div className="grid gap-8 rounded-2xl bg-teal-50 p-6 ring-1 ring-teal-100 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,3fr)] lg:items-center lg:p-8">
        <div>
          <Eyebrow>Expected impact</Eyebrow>
          <h2 id="lp-impact" className="mt-2 text-2xl font-bold tracking-tight text-slate-900">A Safer, More Prepared Odisha</h2>
          <p className="mt-2 text-xs text-slate-600">Design goals for a pilot, not measured results.</p>
        </div>
        <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {items.map((i) => (
            <li key={i.label} className="flex gap-3">
              <LIcon name={i.icon} className="mt-1 h-7 w-7 shrink-0 text-teal-700" />
              <div>
                <p className="text-xl font-bold text-slate-900">{i.big}</p>
                <p className="text-sm font-semibold text-teal-800">{i.label}</p>
                <p className="mt-1 text-sm leading-snug text-slate-600">{i.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ---- Final call to action ---------------------------------------------------------------

function FinalCta() {
  return (
    <section aria-labelledby="lp-cta" className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-800 via-teal-700 to-emerald-700 px-6 py-12 text-white shadow-xl sm:px-12">
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full opacity-20" preserveAspectRatio="none" viewBox="0 0 800 300">
          <path d="M0 220 Q100 180 200 220 T400 220 T600 220 T800 220" fill="none" stroke="#fff" strokeWidth="2" />
          <path d="M0 250 Q100 210 200 250 T400 250 T600 250 T800 250" fill="none" stroke="#fff" strokeWidth="2" />
          <circle cx="700" cy="60" r="90" fill="none" stroke="#fff" strokeWidth="2" />
          <circle cx="700" cy="60" r="140" fill="none" stroke="#fff" strokeWidth="1.5" />
        </svg>
        <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <h2 id="lp-cta" className="text-3xl font-bold tracking-tight">Ready to Build a More Resilient Odisha?</h2>
            <p className="mt-3 text-teal-50">Explore ResQGrid, understand how it works, and access the tools designed for your role.</p>
          </div>
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
            <a href="#roles" className={`${btn.secondary} whitespace-nowrap border-white px-6 text-teal-900`}>
              Get Started <LIcon name="arrowRight" className="h-5 w-5" />
            </a>
            <Link to="/control/login" className="inline-flex min-h-touch select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/70 px-6 text-base font-semibold leading-tight text-white transition-[background-color,border-color,transform] duration-150 hover:-translate-y-px hover:border-white hover:bg-white/10 active:translate-y-0 motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-teal-800">
              <LIcon name="play" className="h-4 w-4" /> Try the Live Demo
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---- Footer -----------------------------------------------------------------------------

function Footer() {
  const link = 'inline-flex min-h-[44px] items-center text-sm text-slate-600 hover:text-teal-800';
  return (
    <footer className="mt-24 border-t border-slate-200 bg-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 sm:grid-cols-2 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
        <div>
          <p className="flex items-center gap-2"><LogoMark className="h-9 w-9" /> <BrandName className="text-base" /></p>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-600">
            Offline-first cyclone preparedness and community response for coastal Odisha. Built by The Mavericks (ITER) for Innovate Odisha 3.0, theme Toofan-Ready Odisha.
          </p>
        </div>
        <nav aria-label="Product">
          <p className="text-sm font-semibold text-slate-900">Product</p>
          <ul className="mt-2">
            <li><a href="#features" className={link}>Features</a></li>
            <li><a href="#how-it-works" className={link}>How It Works</a></li>
            <li><a href="#roles" className={link}>User Roles</a></li>
            <li><a href="#offline" className={link}>Offline-first</a></li>
          </ul>
        </nav>
        <nav id="resources" aria-label="Resources" className="scroll-mt-20">
          <p className="text-sm font-semibold text-slate-900">Resources</p>
          <ul className="mt-2">
            <li><a href="#offline" className={link}>Offline-first design</a></li>
            <li><a href="#how-it-works" className={link}>Response workflow</a></li>
            <li><a href="#disclaimer" className={link}>Safety disclaimer</a></li>
          </ul>
        </nav>
        <nav aria-label="Open the app">
          <p className="text-sm font-semibold text-slate-900">Open the app</p>
          <ul className="mt-2">
            <li><Link to="/setup" className={link}>Citizen app</Link></li>
            <li><Link to="/control/login" className={link}>Field team sign-in</Link></li>
            <li><Link to="/control/login" className={link}>Control room sign-in</Link></li>
          </ul>
        </nav>
      </div>
      <div className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-6xl space-y-2 px-4 py-6 text-xs leading-relaxed text-slate-600 sm:px-6">
          <p id="disclaimer">
            <strong className="text-slate-800">Disclaimer:</strong> ResQGrid supports disaster-response coordination. It does not replace official warnings or emergency services. This is a prototype: every alert in it is a simulated drill, it is not connected to IMD, OSDMA or any government system, and its data is fictional. In an emergency, follow official instructions and call 112.
          </p>
          <p>© 2026 The Mavericks, ITER. Prototype for Innovate Odisha 3.0.</p>
        </div>
      </div>
    </footer>
  );
}

// ---- Page -------------------------------------------------------------------------------

export default function Landing() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'ResQGrid · Toofan Ready Odisha';
    const html = document.documentElement;
    const prevScroll = html.style.scrollBehavior;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) html.style.scrollBehavior = 'smooth';
    return () => {
      document.title = prevTitle;
      html.style.scrollBehavior = prevScroll;
    };
  }, []);

  return (
    <div lang="en" className="min-h-screen overflow-x-hidden bg-white font-sans text-slate-900">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:shadow">
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero />
        <Capabilities />
        <Stakeholders />
        <ChallengeAndSolution />
        <HowItWorks />
        <Roles />
        <Preview />
        <Offline />
        <Impact />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}
