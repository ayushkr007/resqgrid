import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { RouteRes } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon, type IconName } from '../../components/Icon';
import { BrandName, LogoMark } from '../../components/LogoMark';
import { btn, Card, ErrorBox, Loading, PageHeader, inputCls } from '../../components/ui';
import { formatDateTime, formatTime, fromDatetimeLocal, toDatetimeLocal } from '../../lib/format';
import { pickName, useLang } from '../../lib/useLang';
import { useSession } from '../../state/session';
import { CardTitle } from './sosBits';
import {
  areaOptions, presetWindow, sitrepRequest, TIMELINE_ICON, timelineLink, validWindow, WINDOW_PRESETS,
  type AreaOption, type WindowPreset,
} from './reports';

type Choice = WindowPreset | 'custom';

/** Last 2 h / 6 h / 24 h / custom from–to. Returns the chosen window, or an error key. */
function useWindow(initial: WindowPreset) {
  const [choice, setChoice] = useState<Choice>(initial);
  const [anchor, setAnchor] = useState(() => Date.now());
  const [fromStr, setFromStr] = useState(() => toDatetimeLocal(Date.now() - 24 * 3_600_000));
  const [toStr, setToStr] = useState(() => toDatetimeLocal(Date.now()));
  const win = choice === 'custom' ? { from: fromDatetimeLocal(fromStr), to: fromDatetimeLocal(toStr) } : presetWindow(choice, anchor);
  const check = validWindow(win.from, win.to);
  const refresh = useCallback(() => setAnchor(Date.now()), []);
  return { choice, setChoice: (c: Choice) => { setChoice(c); setAnchor(Date.now()); }, refresh, fromStr, setFromStr, toStr, setToStr, win, check };
}

function WindowPicker({ w, idPrefix }: { w: ReturnType<typeof useWindow>; idPrefix: string }) {
  const { t } = useTranslation();
  const choices: Choice[] = [...WINDOW_PRESETS, 'custom'];
  return (
    <div>
      <div role="radiogroup" aria-label={t('timeline.window')} className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
        {choices.map((c) => (
          <button
            key={c} type="button" role="radio" aria-checked={w.choice === c} onClick={() => w.setChoice(c)}
            className={`min-h-touch rounded-lg px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${w.choice === c ? 'bg-teal-700 text-white shadow-sm' : 'text-slate-700 hover:bg-white hover:text-slate-900'}`}
          >
            {t(`timeline.preset.${c}`)}
          </button>
        ))}
      </div>
      {w.choice === 'custom' && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-slate-900" htmlFor={`${idPrefix}-from`}>{t('timeline.from')}
            <input id={`${idPrefix}-from`} type="datetime-local" value={w.fromStr} onChange={(e) => w.setFromStr(e.target.value)} className={inputCls} />
          </label>
          <label className="block text-sm font-semibold text-slate-900" htmlFor={`${idPrefix}-to`}>{t('timeline.to')}
            <input id={`${idPrefix}-to`} type="datetime-local" value={w.toStr} onChange={(e) => w.setToStr(e.target.value)} className={inputCls} />
          </label>
        </div>
      )}
      {w.check !== 'ok' && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{t(`timeline.windowError.${w.check}`)}</p>}
    </div>
  );
}

// ── village picker (/control/village) ─────────────────────────────────────────

export function VillagePicker() {
  const { t } = useTranslation();
  const lang = useLang();
  const staff = useSession((s) => s.staff);
  const tree = useApi((signal) => request('geoTree', { signal }), [staff?.jurisdiction.id], { cacheKey: `geoTree:${staff?.jurisdiction.id ?? ''}` });
  const options = useMemo(() => (tree.data ? areaOptions(tree.data) : []), [tree.data]);

  return (
    <div className="space-y-5">
      <PageHeader title={t('timeline.pickerTitle')} subtitle={t('timeline.pickerHint')} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-w-0">
      {tree.loading && <Loading />}
      {tree.error && !tree.data && <ErrorBox message={errorMessage(tree.error, t('common.offlineError'))} onRetry={tree.reload} />}
      {tree.data && (
        <Card aria-labelledby="villages-title" className="sm:p-6">
          <div className="mb-2"><CardTitle id="villages-title" icon="pin">{t('timeline.villagesTitle')}</CardTitle></div>
          <ul className="space-y-0.5">
            {options.map((o) =>
              o.type === 'village' ? (
                <li key={o.id} style={{ paddingLeft: `${o.depth * 0.75}rem` }}>
                  <Link to={`/control/village/${o.id}`} className="group flex min-h-touch items-center justify-between gap-2 rounded-xl px-3 py-2 font-semibold text-slate-900 transition-colors hover:bg-teal-50 hover:text-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
                    <span className="inline-flex items-center gap-3">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 group-hover:bg-white" aria-hidden="true"><Icon name="pin" className="h-4 w-4" /></span>
                      {pickName(lang, o)}
                    </span>
                    <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:text-teal-700 motion-safe:group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ) : (
                <li key={o.id} style={{ paddingLeft: `${o.depth * 0.75}rem` }} className="px-3 pb-1 pt-4 text-xs font-bold uppercase tracking-[0.12em] text-teal-700 first:pt-1">
                  {t(`timeline.areaType.${o.type}`)}: {pickName(lang, o)}
                </li>
              ),
            )}
          </ul>
        </Card>
      )}
      </div>
      <SitrepBuilder defaultVillageId="" />
      </div>
    </div>
  );
}

// ── SITREP report (printable): laid out as an official situation report ────────

type Tone = 'emerald' | 'amber' | 'orange' | 'teal';
const TONE: Record<Tone, { bar: string; tile: string; num: string; box: string }> = {
  emerald: { bar: 'border-l-emerald-600', tile: 'bg-emerald-50 text-emerald-800', num: 'text-emerald-800', box: 'border-emerald-200 bg-emerald-50/60' },
  amber: { bar: 'border-l-amber-500', tile: 'bg-amber-50 text-amber-800', num: 'text-amber-800', box: 'border-amber-200 bg-amber-50/60' },
  orange: { bar: 'border-l-orange-600', tile: 'bg-orange-50 text-orange-800', num: 'text-orange-800', box: 'border-orange-200 bg-orange-50/60' },
  teal: { bar: 'border-l-teal-600', tile: 'bg-teal-50 text-teal-800', num: 'text-teal-800', box: 'border-teal-200 bg-teal-50/60' },
};

function ReportSection({ n, title, tone, icon, children }: { n: number; title: string; tone: Tone; icon: IconName; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <section className={`report-section rounded-xl border border-slate-200 border-l-4 ${TONE[tone].bar} bg-white px-4 py-3 print:py-2`}>
      <h3 className="flex items-center gap-2.5 text-base font-bold text-slate-900">
        <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${TONE[tone].tile}`} aria-hidden="true"><Icon name={icon} className="h-4 w-4" /></span>
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 [&:lang(or)]:tracking-normal">{t('sitrep.section', { n })}</span>
        <span aria-hidden="true" className="text-slate-300">·</span>
        {title}
      </h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Report({ r }: { r: RouteRes<'sitrep'> }) {
  const { t } = useTranslation();
  const lang = useLang();
  const list = (items: string[], icon: IconName, iconCls: string) =>
    items.length === 0 ? <p className="text-sm italic text-slate-600">{t('sitrep.none')}</p> : (
      <ul className="divide-y divide-slate-100">
        {items.map((x, i) => (
          <li key={i} className="flex gap-2.5 py-1.5 text-sm text-slate-800 print:py-1">
            <Icon name={icon} className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} />
            <span className="min-w-0 break-words">{x}</span>
          </li>
        ))}
      </ul>
    );
  const summary: { label: string; n: number; tone: Tone }[] = [
    { label: t('sitrep.verified'), n: r.verified.length, tone: 'emerald' },
    { label: t('sitrep.unverified'), n: r.unverified.length, tone: 'amber' },
    { label: t('sitrep.pendingActions'), n: r.pending.length, tone: 'orange' },
    { label: t('sitrep.officers'), n: r.officers.length, tone: 'teal' },
  ];
  return (
    <article className="print-report overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-md print:shadow-none" aria-labelledby="sitrep-heading">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-5 py-3 text-white sm:px-6">
          <p className="flex items-center gap-2.5"><LogoMark className="h-8 w-8" /><BrandName light className="text-sm" /></p>
          <p className="rounded-md bg-yellow px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-ink [&:lang(or)]:tracking-normal">{t('sitrep.classification')}</p>
        </div>
        <div className="border-b-2 border-slate-900 px-5 py-4 sm:px-6 print:py-3">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-teal-700 [&:lang(or)]:tracking-normal">{t('sitrep.docType')}</p>
          <h2 id="sitrep-heading" className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{t('sitrep.reportTitle')}</h2>
          <dl className="mt-4 grid overflow-hidden rounded-xl border border-slate-300 text-sm sm:grid-cols-3 sm:divide-x sm:divide-slate-300 print:mt-3 print:grid-cols-3 print:divide-x print:divide-slate-300">
            <div className="border-b border-slate-300 px-3 py-2 sm:border-b-0">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600 [&:lang(or)]:tracking-normal">{t('sitrep.geoArea')}</dt>
              <dd className="mt-0.5 font-bold text-slate-900">{r.jurisdiction}</dd>
            </div>
            <div className="border-b border-slate-300 px-3 py-2 sm:border-b-0">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600 [&:lang(or)]:tracking-normal">{t('sitrep.reportPeriod')}</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">{formatDateTime(r.from, lang)} – {formatDateTime(r.to, lang)} IST</dd>
            </div>
            <div className="px-3 py-2">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600 [&:lang(or)]:tracking-normal">{t('sitrep.generatedAt')}</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">{formatDateTime(r.generatedAt, lang)} IST</dd>
            </div>
          </dl>
        </div>
      </header>

      <div className="space-y-3 px-5 py-4 sm:px-6 print:space-y-2 print:py-3">
        <section className="report-section" aria-label={t('sitrep.summary')}>
          <ul className="grid grid-cols-2 gap-2 md:grid-cols-4 print:grid-cols-4">
            {summary.map((x) => (
              <li key={x.label} className={`rounded-xl border px-3 py-2 ${TONE[x.tone].box}`}>
                <p className={`text-2xl font-bold leading-none tabular-nums ${TONE[x.tone].num}`}>{x.n}</p>
                <p className="mt-1 text-xs font-semibold leading-snug text-slate-700">{x.label}</p>
              </li>
            ))}
          </ul>
        </section>
        <ReportSection n={1} title={t('sitrep.verified')} tone="emerald" icon="check">{list(r.verified, 'check', 'text-emerald-700')}</ReportSection>
        <ReportSection n={2} title={t('sitrep.unverified')} tone="amber" icon="alert">{list(r.unverified, 'alert', 'text-amber-700')}</ReportSection>
        <ReportSection n={3} title={t('sitrep.pendingActions')} tone="orange" icon="clock">{list(r.pending, 'clock', 'text-orange-700')}</ReportSection>
        <ReportSection n={4} title={t('sitrep.officers')} tone="teal" icon="user">
          {r.officers.length === 0 ? <p className="text-sm italic text-slate-600">{t('sitrep.none')}</p> : (
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b-2 border-slate-300 text-xs uppercase tracking-wide text-slate-600 [&:lang(or)]:tracking-normal">
                  <th className="py-1.5 pr-3 font-semibold">{t('sitrep.col.name')}</th>
                  <th className="py-1.5 pr-3 font-semibold">{t('sitrep.col.role')}</th>
                  <th className="py-1.5 text-right font-semibold">{t('sitrep.col.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {r.officers.map((o) => (
                  <tr key={`${o.name}-${o.role}`} className="border-b border-slate-100 even:bg-slate-50">
                    <td className="py-1.5 pr-3 font-semibold text-slate-900">{o.name}</td>
                    <td className="py-1.5 pr-3 text-slate-700">{t(`user.role.${o.role}`, { defaultValue: o.role })}</td>
                    <td className="py-1.5 text-right font-semibold tabular-nums text-slate-900">{o.actions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </ReportSection>
      </div>

      <footer className="border-t border-slate-300 bg-slate-50 px-5 py-3 text-xs text-slate-600 sm:px-6 print:py-2">
        <p className="min-w-0">
          {t('sitrep.preparedBy')} · {t('sitrep.generatedAt')}: <span className="tabular-nums">{formatDateTime(r.generatedAt, lang)} IST</span><br />
          {t('sitrep.footer')} <span className="ml-2 whitespace-nowrap font-bold uppercase tracking-wide text-slate-700 [&:lang(or)]:tracking-normal">— {t('sitrep.endOfReport')} —</span>
        </p>
      </footer>
    </article>
  );
}

function SitrepBuilder({ defaultVillageId }: { defaultVillageId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const staff = useSession((s) => s.staff);
  const tree = useApi((signal) => request('geoTree', { signal }), [staff?.jurisdiction.id], { cacheKey: `geoTree:${staff?.jurisdiction.id ?? ''}` });
  const options = useMemo(() => (tree.data ? areaOptions(tree.data) : []), [tree.data]);
  const [areaId, setAreaId] = useState<string>('');
  const area: AreaOption | undefined =
    options.find((o) => o.id === areaId) ?? options.find((o) => o.id === staff?.jurisdiction.id) ?? options.find((o) => o.id === defaultVillageId) ?? options[0];
  const w = useWindow('2h');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<RouteRes<'sitrep'> | null>(null);

  const generate = async () => {
    if (!area || w.check !== 'ok') return;
    w.refresh();
    setBusy(true); setError(null);
    try {
      const win = w.choice === 'custom' ? w.win : presetWindow(w.choice, Date.now());
      setReport(await request('sitrep', { body: sitrepRequest(area, win.from, win.to) }));
    } catch (e) {
      setError(errorMessage(e as Error, t('common.offlineError')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card aria-labelledby="sitrep-title" className="min-w-0 sm:p-6">
      <div className="no-print">
        <CardTitle id="sitrep-title" icon="list">{t('sitrep.title')}</CardTitle>
        <p className="mt-2 text-sm text-slate-600">{t('sitrep.hint')}</p>
        <label htmlFor="sitrep-area" className="mt-4 block text-sm font-semibold text-slate-900">{t('sitrep.area')}</label>
        <select id="sitrep-area" value={area?.id ?? ''} onChange={(e) => setAreaId(e.target.value)} className={inputCls} disabled={!options.length}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>{' '.repeat(o.depth * 3)}{t(`timeline.areaType.${o.type}`)}: {pickName(lang, o)}</option>
          ))}
        </select>
        <p className="mt-4 text-sm font-semibold text-slate-900">{t('sitrep.window')}</p>
        <div className="mt-1"><WindowPicker w={w} idPrefix="sitrep" /></div>
        <div className="mt-5 flex flex-wrap gap-3 border-t border-slate-100 pt-4">
          <button type="button" onClick={generate} disabled={busy || !area || w.check !== 'ok'} className={btn.primary}>
            <Icon name="list" className="h-4 w-4" />{busy ? t('sitrep.generating') : t('sitrep.generate')}
          </button>
          {report && (
            <button type="button" onClick={() => window.print()} className={btn.secondary}>
              <Icon name="download" className="h-4 w-4" />{t('sitrep.print')}
            </button>
          )}
        </div>
        {error && <div className="mt-3"><ErrorBox message={error} /></div>}
      </div>
      {report && <div className="mt-5"><Report r={report} /></div>}
    </Card>
  );
}

// ── village timeline (/control/village/:id) ───────────────────────────────────

export default function A6Timeline() {
  const { t } = useTranslation();
  const lang = useLang();
  const { id = '' } = useParams();
  const w = useWindow('24h');
  const ok = w.check === 'ok';
  // A preset window ("last 24 h") slides forward every 15 s so new events appear; a custom window stays put.
  const { choice, refresh } = w;
  useEffect(() => {
    if (choice === 'custom') return;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 15_000);
    return () => clearInterval(timer);
  }, [choice, refresh]);
  const tl = useApi(
    (signal) => request('villageTimeline', { params: { id }, query: { from: w.win.from, to: w.win.to }, signal }),
    [id, w.win.from, w.win.to],
    { enabled: !!id && ok },
  );

  return (
    <div className="space-y-5">
      <header className="no-print">
        <Link to="/control/village" className={btn.link}><Icon name="chevronLeft" className="h-4 w-4" />{t('timeline.allVillages')}</Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-[1.75rem]">{t('timeline.title', { village: tl.data?.villageName ?? '…' })}</h1>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card aria-labelledby="tl-title" className="no-print min-w-0 sm:p-6 xl:sticky xl:top-6">
          <CardTitle id="tl-title" icon="clock">{t('timeline.events')}</CardTitle>
          <div className="mt-4"><WindowPicker w={w} idPrefix="tl" /></div>
          {tl.loading && <Loading />}
          {tl.error && !tl.data && <ErrorBox message={errorMessage(tl.error, t('common.offlineError'))} onRetry={tl.reload} />}
          {tl.data && tl.data.entries.length === 0 && <p className="mt-4 rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-sm text-slate-600">{t('timeline.empty')}</p>}
          {tl.data && tl.data.entries.length > 0 && (
            <div className="mt-5 overflow-y-auto rounded-xl pr-1 xl:max-h-[calc(100dvh-16rem)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600" tabIndex={0} aria-label={t('timeline.events')}>
            <ol className="relative ml-4 space-y-5 border-l-2 border-slate-200 pl-6 pt-1">
              {tl.data.entries.map((e) => {
                const link = timelineLink(e);
                return (
                  <li key={e.id} className="relative">
                    <span className="absolute -left-[2.5rem] top-0 flex h-8 w-8 items-center justify-center rounded-full bg-teal-50 text-teal-700 ring-4 ring-white" aria-hidden="true">
                      <Icon name={TIMELINE_ICON[e.kind] ?? 'clock'} className="h-4 w-4" />
                    </span>
                    <p className="text-xs font-bold tabular-nums text-teal-800">{formatTime(e.at, lang)} IST</p>
                    {link ? (
                      <Link to={link} className="font-semibold text-slate-900 underline decoration-teal-600/40 underline-offset-2 hover:text-teal-800 hover:decoration-teal-700">{e.title}</Link>
                    ) : (
                      <p className="font-semibold text-slate-900">{e.title}</p>
                    )}
                    <p className="text-sm text-slate-600">{e.actorName}</p>
                  </li>
                );
              })}
            </ol>
            </div>
          )}
        </Card>
        <SitrepBuilder defaultVillageId={id} />
      </div>
    </div>
  );
}
