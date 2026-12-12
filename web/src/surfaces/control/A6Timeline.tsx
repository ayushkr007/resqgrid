import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { RouteRes } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { btn, Card, ErrorBox, Loading, inputCls } from '../../components/ui';
import { formatDateTime, formatTime, fromDatetimeLocal, toDatetimeLocal } from '../../lib/format';
import { pickName, useLang } from '../../lib/useLang';
import { useSession } from '../../state/session';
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
      <div role="radiogroup" aria-label={t('timeline.window')} className="flex flex-wrap gap-2">
        {choices.map((c) => (
          <button
            key={c} type="button" role="radio" aria-checked={w.choice === c} onClick={() => w.setChoice(c)}
            className={`min-h-touch rounded-xl border px-3 text-sm font-semibold ${w.choice === c ? 'border-navy bg-navy text-white' : 'border-line bg-white'}`}
          >
            {t(`timeline.preset.${c}`)}
          </button>
        ))}
      </div>
      {w.choice === 'custom' && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold" htmlFor={`${idPrefix}-from`}>{t('timeline.from')}
            <input id={`${idPrefix}-from`} type="datetime-local" value={w.fromStr} onChange={(e) => w.setFromStr(e.target.value)} className={inputCls} />
          </label>
          <label className="block text-sm font-semibold" htmlFor={`${idPrefix}-to`}>{t('timeline.to')}
            <input id={`${idPrefix}-to`} type="datetime-local" value={w.toStr} onChange={(e) => w.setToStr(e.target.value)} className={inputCls} />
          </label>
        </div>
      )}
      {w.check !== 'ok' && <p role="alert" className="mt-2 text-sm font-semibold text-[#9B1C1C]">{t(`timeline.windowError.${w.check}`)}</p>}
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
      <header>
        <h1 className="text-2xl font-bold">{t('timeline.pickerTitle')}</h1>
        <p className="text-sm text-muted">{t('timeline.pickerHint')}</p>
      </header>
      {tree.loading && <Loading />}
      {tree.error && !tree.data && <ErrorBox message={errorMessage(tree.error, t('common.offlineError'))} onRetry={tree.reload} />}
      {tree.data && (
        <Card>
          <ul className="divide-y divide-line">
            {options.map((o) =>
              o.type === 'village' ? (
                <li key={o.id} style={{ paddingLeft: `${o.depth * 0.75}rem` }}>
                  <Link to={`/control/village/${o.id}`} className="flex min-h-touch items-center justify-between gap-2 py-2 font-semibold hover:text-blue">
                    <span className="inline-flex items-center gap-2"><Icon name="pin" className="h-4 w-4 text-muted" />{pickName(lang, o)}</span>
                    <Icon name="chevronRight" className="h-4 w-4 text-muted" />
                  </Link>
                </li>
              ) : (
                <li key={o.id} style={{ paddingLeft: `${o.depth * 0.75}rem` }} className="py-2 text-xs font-bold uppercase tracking-wide text-muted">
                  {t(`timeline.areaType.${o.type}`)}: {pickName(lang, o)}
                </li>
              ),
            )}
          </ul>
        </Card>
      )}
    </div>
  );
}

// ── SITREP report (printable) ─────────────────────────────────────────────────

function Report({ r }: { r: RouteRes<'sitrep'> }) {
  const { t } = useTranslation();
  const lang = useLang();
  const list = (items: string[], empty: string) =>
    items.length === 0 ? <p className="text-sm text-muted">{empty}</p> : <ul className="list-disc space-y-1 pl-5 text-sm">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
  return (
    <article className="print-report rounded-2xl border-2 border-navy bg-white p-5" aria-labelledby="sitrep-heading">
      <header className="border-b border-line pb-3">
        <h2 id="sitrep-heading" className="text-xl font-bold tracking-wide">{t('sitrep.reportTitle')}</h2>
        <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
          <div><dt className="font-semibold text-muted">{t('sitrep.area')}</dt><dd className="font-semibold">{r.jurisdiction}</dd></div>
          <div><dt className="font-semibold text-muted">{t('sitrep.window')}</dt><dd>{formatDateTime(r.from, lang)} – {formatDateTime(r.to, lang)} IST</dd></div>
          <div><dt className="font-semibold text-muted">{t('sitrep.generated')}</dt><dd>{formatDateTime(r.generatedAt, lang)} IST</dd></div>
        </dl>
      </header>
      <section className="report-section mt-4"><h3 className="mb-1 font-bold">{t('sitrep.verified')}</h3>{list(r.verified, t('sitrep.none'))}</section>
      <section className="report-section mt-4"><h3 className="mb-1 font-bold">{t('sitrep.unverified')}</h3>{list(r.unverified, t('sitrep.none'))}</section>
      <section className="report-section mt-4"><h3 className="mb-1 font-bold">{t('sitrep.pending')}</h3>{list(r.pending, t('sitrep.none'))}</section>
      <section className="report-section mt-4">
        <h3 className="mb-1 font-bold">{t('sitrep.officers')}</h3>
        {r.officers.length === 0 ? <p className="text-sm text-muted">{t('sitrep.none')}</p> : (
          <table className="w-full border-collapse text-left text-sm">
            <thead><tr className="border-b border-line"><th className="py-1 pr-3">{t('sitrep.col.name')}</th><th className="py-1 pr-3">{t('sitrep.col.role')}</th><th className="py-1 text-right">{t('sitrep.col.actions')}</th></tr></thead>
            <tbody>
              {r.officers.map((o) => (
                <tr key={`${o.name}-${o.role}`} className="border-b border-line">
                  <td className="py-1 pr-3">{o.name}</td>
                  <td className="py-1 pr-3">{t(`user.role.${o.role}`, { defaultValue: o.role })}</td>
                  <td className="py-1 text-right tabular-nums">{o.actions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <footer className="mt-5 border-t border-line pt-2 text-xs text-muted">{t('sitrep.footer')}</footer>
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
    <Card aria-labelledby="sitrep-title" className="min-w-0">
      <div className="no-print">
        <h2 id="sitrep-title" className="text-lg font-bold">{t('sitrep.title')}</h2>
        <p className="mt-1 text-sm text-muted">{t('sitrep.hint')}</p>
        <label htmlFor="sitrep-area" className="mt-3 block text-sm font-semibold">{t('sitrep.area')}</label>
        <select id="sitrep-area" value={area?.id ?? ''} onChange={(e) => setAreaId(e.target.value)} className={inputCls} disabled={!options.length}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>{' '.repeat(o.depth * 3)}{t(`timeline.areaType.${o.type}`)}: {pickName(lang, o)}</option>
          ))}
        </select>
        <p className="mt-3 text-sm font-semibold">{t('sitrep.window')}</p>
        <div className="mt-1"><WindowPicker w={w} idPrefix="sitrep" /></div>
        <div className="mt-4 flex flex-wrap gap-2">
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
      {report && <div className="mt-4"><Report r={report} /></div>}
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
      <header className="no-print flex flex-wrap items-end justify-between gap-2">
        <div>
          <Link to="/control/village" className={btn.link}><Icon name="chevronLeft" className="h-4 w-4" />{t('timeline.allVillages')}</Link>
          <h1 className="text-2xl font-bold">{t('timeline.title', { village: tl.data?.villageName ?? '…' })}</h1>
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card aria-labelledby="tl-title" className="no-print min-w-0">
          <h2 id="tl-title" className="text-lg font-bold">{t('timeline.events')}</h2>
          <div className="mt-2"><WindowPicker w={w} idPrefix="tl" /></div>
          {tl.loading && <Loading />}
          {tl.error && !tl.data && <ErrorBox message={errorMessage(tl.error, t('common.offlineError'))} onRetry={tl.reload} />}
          {tl.data && tl.data.entries.length === 0 && <p className="mt-4 text-sm text-muted">{t('timeline.empty')}</p>}
          {tl.data && tl.data.entries.length > 0 && (
            <div className="mt-4 max-h-[36rem] overflow-y-auto pr-1" tabIndex={0} aria-label={t('timeline.events')}>
            <ol className="relative ml-4 space-y-4 border-l-2 border-line pl-5">
              {tl.data.entries.map((e) => {
                const link = timelineLink(e);
                return (
                  <li key={e.id} className="relative">
                    <span className="absolute -left-[2.05rem] top-0 flex h-7 w-7 items-center justify-center rounded-full border border-line bg-white">
                      <Icon name={TIMELINE_ICON[e.kind] ?? 'clock'} className="h-4 w-4" />
                    </span>
                    <p className="text-xs font-bold tabular-nums text-muted">{formatTime(e.at, lang)} IST</p>
                    {link ? (
                      <Link to={link} className="font-semibold text-blue underline-offset-2 hover:underline">{e.title}</Link>
                    ) : (
                      <p className="font-semibold">{e.title}</p>
                    )}
                    <p className="text-sm text-muted">{e.actorName}</p>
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
