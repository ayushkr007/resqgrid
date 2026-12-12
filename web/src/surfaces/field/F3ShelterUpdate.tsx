import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ShelterDTO, SupplyStatus } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { PendingSyncBadge } from '../../components/PendingSyncBadge';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, FieldError, IconTile, inputCls, Loading, PageHeader, SavedCopyNote } from '../../components/ui';
import { formatTime, relativeTime } from '../../lib/format';
import {
  buildShelterPayload, clampOccupancy, fillPct, formFromShelter, isUnverified, pickManagerShelter,
  READINESS_KEYS, SUPPLY_KEYS, SUPPLY_LEVELS, validateOccupancy, type ShelterForm, type SupplyKey,
} from '../../lib/shelter';
import { pickName, useLang } from '../../lib/useLang';
import { nudgeOutstanding } from '../../lib/nudge';
import { NeedsLoginBanner } from '../../offline/NeedsLoginBanner';
import { enqueue, retryItem } from '../../offline/sync';
import { useOutboxKind } from '../../offline/useLive';
import { newUuid, useSession } from '../../state/session';

/** Selected look per level: colour AND text (and a tick), never colour alone. */
const LEVEL_ON: Record<SupplyStatus, string> = {
  ok: 'border-emerald-700 bg-emerald-50 text-emerald-800 shadow-sm',
  low: 'border-orange-700 bg-orange-50 text-orange-800 shadow-sm',
  out: 'border-red-700 bg-red-50 text-red-700 shadow-sm',
};

function SupplyRow({ k, value, onChange }: { k: SupplyKey; value: SupplyStatus; onChange: (v: SupplyStatus) => void }) {
  const { t } = useTranslation();
  const id = `supply-${k}`;
  return (
    <div role="radiogroup" aria-labelledby={id} className="py-3">
      <p id={id} className="mb-2 break-words text-sm font-semibold text-slate-900">{t(`shelter.supply.${k}`)}</p>
      <div className="grid grid-cols-3 gap-1.5">
        {SUPPLY_LEVELS.map((lvl) => {
          const on = value === lvl;
          return (
            <button
              key={lvl} type="button" role="radio" aria-checked={on} onClick={() => onChange(lvl)}
              className={`inline-flex min-h-touch min-w-0 items-center justify-center gap-1 rounded-xl border-2 px-2 text-center text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 ${on ? LEVEL_ON[lvl] : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'}`}
            >
              {on && <Icon name="check" className="h-4 w-4 shrink-0" />}
              {t(`shelter.level.${lvl}`)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Editor({ shelter, onSaved }: { shelter: ShelterDTO; onSaved: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const [form, setForm] = useState<ShelterForm>(() => formFromShelter(shelter));
  const [countText, setCountText] = useState(String(shelter.occupancy));

  const queued = useOutboxKind('shelter.update').filter((i) => (i.payload as { shelterId: string }).shelterId === shelter.id);
  const waiting = queued.filter((i) => i.status === 'pending' || i.status === 'syncing');
  const failed = queued.find((i) => i.status === 'failed');
  const lastDone = queued.filter((i) => i.status === 'done').sort((a, b) => b.createdAt - a.createdAt)[0];

  // When a queued update is confirmed, fetch the shelter again so status and "Verified" come from the server.
  const doneCount = queued.filter((i) => i.status === 'done').length;
  const seen = useRef(doneCount);
  useEffect(() => {
    if (doneCount !== seen.current) { seen.current = doneCount; onSaved(); }
  }, [doneCount, onSaved]);

  const problem = validateOccupancy(form.occupancy, shelter.capacity);
  // Unsaved edits hide the old "Saved" note, so it never contradicts what is on screen.
  const saved = formFromShelter(shelter);
  const dirty = form.occupancy !== saved.occupancy
    || JSON.stringify(form.supplies) !== JSON.stringify(saved.supplies)
    || JSON.stringify(form.readiness) !== JSON.stringify(saved.readiness);
  const setOcc = (n: number) => { const v = clampOccupancy(n); setForm((f) => ({ ...f, occupancy: v })); setCountText(String(v)); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (problem) return;
    const clientId = newUuid();
    await enqueue('shelter.update', buildShelterPayload(form, shelter.id, clientId), clientId);
    setForm((f) => ({ ...f, note: '', needItem: '', needQty: '' }));
  }

  const pct = fillPct(form.occupancy, shelter.capacity);
  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <Card aria-labelledby="occ-title">
        <h2 id="occ-title" className="text-xs font-bold uppercase tracking-[0.14em] [&:lang(or)]:tracking-normal text-teal-700">{t('shelter.occupancy')}</h2>
        <div className="mt-4 flex items-center justify-center gap-3">
          <button type="button" aria-label={t('shelter.minus')} onClick={() => setOcc(form.occupancy - 1)} disabled={form.occupancy <= 0}
            className="h-16 w-16 shrink-0 rounded-2xl border-2 border-teal-700 bg-white text-3xl font-bold text-teal-700 shadow-sm transition-colors hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40">−</button>
          <label htmlFor="occ" className="sr-only">{t('shelter.count')}</label>
          <input
            id="occ" type="text" inputMode="numeric" pattern="[0-9]*" value={countText}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCountText(digits);
              setForm((f) => ({ ...f, occupancy: digits === '' ? 0 : Number(digits) }));
            }}
            aria-describedby="occ-error"
            aria-invalid={!!problem}
            className="h-16 w-28 min-w-0 rounded-2xl border-2 border-slate-200 bg-slate-50 text-center text-3xl font-bold tabular-nums text-slate-900 transition-colors focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
          <button type="button" aria-label={t('shelter.plus')} onClick={() => setOcc(form.occupancy + 1)}
            className="h-16 w-16 shrink-0 rounded-2xl bg-teal-700 text-3xl font-bold text-white shadow-sm transition-colors hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2">+</button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" aria-label={t('shelter.minus10')} onClick={() => setOcc(form.occupancy - 10)} disabled={form.occupancy <= 0} className={btn.secondary}>−10</button>
          <button type="button" aria-label={t('shelter.plus10')} onClick={() => setOcc(form.occupancy + 10)} className={btn.secondary}>+10</button>
        </div>
        <div className="mt-4 rounded-xl bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
            <div className={`h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300 ${problem === 'over' || pct >= 90 ? 'bg-red' : pct > 0 ? 'bg-amber-500' : 'bg-green'}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 break-words text-center text-base font-semibold text-slate-900">{t('shelter.ofCapacity', { n: form.occupancy, cap: shelter.capacity })}</p>
        </div>
        <FieldError id="occ-error" message={problem === 'over' ? t('shelter.over', { cap: shelter.capacity }) : problem === 'negative' ? t('shelter.negative') : undefined} />
      </Card>

      <Card aria-labelledby="sup-title">
        <h2 id="sup-title" className="text-xs font-bold uppercase tracking-[0.14em] [&:lang(or)]:tracking-normal text-teal-700">{t('shelter.supplies')}</h2>
        <div className="mt-1 divide-y divide-slate-100">
          {SUPPLY_KEYS.map((k) => (
            <SupplyRow key={k} k={k} value={form.supplies[k]} onChange={(v) => setForm((f) => ({ ...f, supplies: { ...f.supplies, [k]: v } }))} />
          ))}
        </div>
      </Card>

      <Card aria-labelledby="ready-title">
        <h2 id="ready-title" className="text-xs font-bold uppercase tracking-[0.14em] [&:lang(or)]:tracking-normal text-teal-700">{t('shelter.readiness')}</h2>
        <div className="mt-3 space-y-2">
          {READINESS_KEYS.map((k) => (
            <label key={k} className="flex min-h-touch cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 transition-colors hover:border-teal-600 has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-600">
              <input type="checkbox" checked={form.readiness[k]} onChange={(e) => setForm((f) => ({ ...f, readiness: { ...f.readiness, [k]: e.target.checked } }))}
                className="h-6 w-6 shrink-0 accent-teal-700" />
              <span className="min-w-0 flex-1 break-words text-base text-slate-900">{t(`shelter.ready.${k}`)}</span>
            </label>
          ))}
        </div>
      </Card>

      <Card aria-labelledby="need-title">
        <h2 id="need-title" className="text-xs font-bold uppercase tracking-[0.14em] [&:lang(or)]:tracking-normal text-teal-700">{t('shelter.need')}</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
          <div className="min-w-0">
            <label htmlFor="need-item" className="block text-sm font-semibold text-slate-900">{t('shelter.needItem')}</label>
            <input id="need-item" type="text" maxLength={100} value={form.needItem} placeholder={t('shelter.needItemPlaceholder')}
              onChange={(e) => setForm((f) => ({ ...f, needItem: e.target.value }))} className={inputCls} />
          </div>
          <div className="max-w-[10rem] sm:max-w-none">
            <label htmlFor="need-qty" className="block text-sm font-semibold text-slate-900">{t('shelter.needQty')}</label>
            <input id="need-qty" type="text" inputMode="numeric" value={form.needQty}
              onChange={(e) => setForm((f) => ({ ...f, needQty: e.target.value.replace(/\D/g, '').slice(0, 6) }))} className={inputCls} />
          </div>
        </div>
        <label htmlFor="shelter-note" className="mt-3 block text-sm font-semibold text-slate-900">{t('shelter.note')}</label>
        <textarea id="shelter-note" rows={2} maxLength={300} value={form.note} placeholder={t('shelter.notePlaceholder')}
          onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
          className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 transition-colors placeholder:text-slate-500 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
      </Card>

      {waiting.length > 0 && (
        <div role="status" className="rounded-xl bg-orange-50 px-3 py-2 text-sm text-orange-800 ring-1 ring-inset ring-orange-200">
          <PendingSyncBadge />
          <p className="mt-1">{t('shelter.waiting')}</p>
        </div>
      )}
      {failed && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
          <p>{failed.lastError ?? t('requests.failed')}</p>
          <button type="button" onClick={() => void retryItem(failed.clientId)} className="mt-1 inline-flex min-h-touch items-center gap-1.5 underline">
            <Icon name="sync" className="h-4 w-4" />{t('requests.retry')}
          </button>
        </div>
      )}
      {waiting.length === 0 && !failed && !dirty && lastDone && shelter.lastVerifiedAt !== null && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
          <Icon name="check" className="mt-0.5 h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1">{t('shelter.saved', { time: formatTime(shelter.lastVerifiedAt, lang) })}</span>
        </p>
      )}

      <button type="submit" disabled={!!problem} className={`${btn.primary} ${btn.lg} w-full`}>
        <Icon name="check" />{t('shelter.save')}
      </button>
    </form>
  );
}

/** F3 — the shelter manager's own shelter: people count, supplies, readiness, requests. Works offline. */
export default function F3ShelterUpdate() {
  const { t } = useTranslation();
  const lang = useLang();
  const staff = useSession((s) => s.staff);
  const villageId = staff?.jurisdiction.type === 'village' ? staff.jurisdiction.id : undefined;
  const list = useApi(
    (signal) => request('listShelters', { query: villageId ? { villageId } : {}, signal }),
    [villageId],
    // Polls so a "please update" request from the control room shows up without a reload.
    { cacheKey: `f3-shelters:${villageId ?? 'all'}`, pollMs: 30_000 },
  );
  const shelter = list.data ? pickManagerShelter(list.data, staff?.name) : null;

  let body;
  if (list.loading) body = <Loading />;
  else if (!list.data) body = <ErrorBox message={errorMessage(list.error, t('common.offlineError'))} onRetry={list.reload} />;
  else if (!shelter) body = <Card><p className="text-sm text-slate-600">{t('shelter.notFound')}</p></Card>;
  else {
    const unverified = isUnverified(shelter.status, shelter.lastVerifiedAt);
    body = (
      <div className="space-y-4">
        {nudgeOutstanding(shelter) && shelter.lastNudgedAt !== null && (
          <p role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-base font-bold text-amber-900 shadow-sm">
            <Icon name="megaphone" className="mt-0.5 h-5 w-5 shrink-0" />
            <span className="min-w-0 flex-1">{t('shelter.nudged', { time: formatTime(shelter.lastNudgedAt, lang) })}</span>
          </p>
        )}
        <Card aria-labelledby="sh-name">
          <div className="flex items-start gap-3">
            <IconTile name="shelter" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start gap-2">
                <h2 id="sh-name" className="min-w-0 flex-1 break-words text-lg font-bold leading-snug text-slate-900">{pickName(lang, shelter)}</h2>
                <StatusChip kind="shelter" status={shelter.status} />
              </div>
          <p className={`mt-1 flex items-start gap-1.5 text-sm ${unverified ? 'font-semibold text-amber' : 'text-slate-600'}`}>
            <Icon name="clock" className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 break-words">{unverified || shelter.lastVerifiedAt === null
              ? t('shelter.notVerified')
              : t('shelter.lastVerified', { ago: relativeTime(shelter.lastVerifiedAt, Date.now(), lang) })}</span>
          </p>
            </div>
          </div>
          <div className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="text-sm font-bold text-slate-900">{t('shelter.openNeeds')}</h3>
          {shelter.openNeeds.length === 0 ? (
            <p className="mt-1 text-sm text-slate-600">{t('shelter.noNeeds')}</p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-sm text-slate-800">
              {shelter.openNeeds.map((n) => (
                <li key={n.id} className="flex items-start gap-2">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                  <span className="min-w-0 flex-1 break-words">{t('shelter.needLine', { item: n.item, qty: n.quantity })} · {relativeTime(n.createdAt, Date.now(), lang)}</span>
                </li>
              ))}
            </ul>
          )}
          </div>
        </Card>
        {/* key: re-prefill the form from the server copy after each confirmed save */}
        <Editor key={`${shelter.id}:${shelter.lastVerifiedAt ?? 0}`} shelter={shelter} onSaved={list.reload} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <NeedsLoginBanner />
      <div className="-mb-1">
        <PageHeader title={t('shelter.title')} subtitle={t('shelter.subtitle')} />
      </div>
      {list.fromCache && list.error && <SavedCopyNote at={list.updatedAt} />}
      {body}
    </div>
  );
}
