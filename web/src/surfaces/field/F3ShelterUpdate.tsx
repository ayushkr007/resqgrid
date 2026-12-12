import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ShelterDTO, SupplyStatus } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { PendingSyncBadge } from '../../components/PendingSyncBadge';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, FieldError, inputCls, Loading, SavedCopyNote } from '../../components/ui';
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
  ok: 'border-[#14652F] bg-[#DDF3E4] text-[#14652F]',
  low: 'border-[#8A3B05] bg-[#FDEBD3] text-[#8A3B05]',
  out: 'border-[#9B1C1C] bg-[#FBDADA] text-[#9B1C1C]',
};

function SupplyRow({ k, value, onChange }: { k: SupplyKey; value: SupplyStatus; onChange: (v: SupplyStatus) => void }) {
  const { t } = useTranslation();
  const id = `supply-${k}`;
  return (
    <div role="radiogroup" aria-labelledby={id} className="py-2">
      <p id={id} className="mb-1.5 text-sm font-semibold">{t(`shelter.supply.${k}`)}</p>
      <div className="grid grid-cols-3 gap-1.5">
        {SUPPLY_LEVELS.map((lvl) => {
          const on = value === lvl;
          return (
            <button
              key={lvl} type="button" role="radio" aria-checked={on} onClick={() => onChange(lvl)}
              className={`inline-flex min-h-touch items-center justify-center gap-1 rounded-lg border-2 px-2 text-sm font-bold ${on ? LEVEL_ON[lvl] : 'border-line bg-white text-ink'}`}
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
        <h2 id="occ-title" className="text-sm font-bold uppercase tracking-wide text-muted">{t('shelter.occupancy')}</h2>
        <div className="mt-3 flex items-center justify-center gap-3">
          <button type="button" aria-label={t('shelter.minus')} onClick={() => setOcc(form.occupancy - 1)} disabled={form.occupancy <= 0}
            className="h-16 w-16 shrink-0 rounded-full border-2 border-navy bg-white text-3xl font-bold text-navy disabled:opacity-40">−</button>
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
            className="h-16 w-28 min-w-0 rounded-xl border-2 border-line bg-white text-center text-3xl font-bold focus:border-blue"
          />
          <button type="button" aria-label={t('shelter.plus')} onClick={() => setOcc(form.occupancy + 1)}
            className="h-16 w-16 shrink-0 rounded-full bg-navy text-3xl font-bold text-white">+</button>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" aria-label={t('shelter.minus10')} onClick={() => setOcc(form.occupancy - 10)} disabled={form.occupancy <= 0} className={btn.secondary}>−10</button>
          <button type="button" aria-label={t('shelter.plus10')} onClick={() => setOcc(form.occupancy + 10)} className={btn.secondary}>+10</button>
        </div>
        <div className="mt-3">
          <div className="h-3 w-full overflow-hidden rounded-full bg-bg" aria-hidden="true">
            <div className={`h-full rounded-full ${problem === 'over' || pct >= 90 ? 'bg-red' : pct > 0 ? 'bg-amber' : 'bg-green'}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-center text-base font-semibold">{t('shelter.ofCapacity', { n: form.occupancy, cap: shelter.capacity })}</p>
        </div>
        <FieldError id="occ-error" message={problem === 'over' ? t('shelter.over', { cap: shelter.capacity }) : problem === 'negative' ? t('shelter.negative') : undefined} />
      </Card>

      <Card aria-labelledby="sup-title">
        <h2 id="sup-title" className="text-sm font-bold uppercase tracking-wide text-muted">{t('shelter.supplies')}</h2>
        <div className="divide-y divide-line">
          {SUPPLY_KEYS.map((k) => (
            <SupplyRow key={k} k={k} value={form.supplies[k]} onChange={(v) => setForm((f) => ({ ...f, supplies: { ...f.supplies, [k]: v } }))} />
          ))}
        </div>
      </Card>

      <Card aria-labelledby="ready-title">
        <h2 id="ready-title" className="text-sm font-bold uppercase tracking-wide text-muted">{t('shelter.readiness')}</h2>
        <div className="mt-2 space-y-1">
          {READINESS_KEYS.map((k) => (
            <label key={k} className="flex min-h-touch cursor-pointer items-center gap-3 rounded-lg px-1">
              <input type="checkbox" checked={form.readiness[k]} onChange={(e) => setForm((f) => ({ ...f, readiness: { ...f.readiness, [k]: e.target.checked } }))}
                className="h-6 w-6 shrink-0 accent-navy" />
              <span className="text-base">{t(`shelter.ready.${k}`)}</span>
            </label>
          ))}
        </div>
      </Card>

      <Card aria-labelledby="need-title">
        <h2 id="need-title" className="text-sm font-bold uppercase tracking-wide text-muted">{t('shelter.need')}</h2>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_7rem]">
          <div className="min-w-0">
            <label htmlFor="need-item" className="block text-sm font-semibold">{t('shelter.needItem')}</label>
            <input id="need-item" type="text" maxLength={100} value={form.needItem} placeholder={t('shelter.needItemPlaceholder')}
              onChange={(e) => setForm((f) => ({ ...f, needItem: e.target.value }))} className={inputCls} />
          </div>
          <div className="max-w-[10rem] sm:max-w-none">
            <label htmlFor="need-qty" className="block text-sm font-semibold">{t('shelter.needQty')}</label>
            <input id="need-qty" type="text" inputMode="numeric" value={form.needQty}
              onChange={(e) => setForm((f) => ({ ...f, needQty: e.target.value.replace(/\D/g, '').slice(0, 6) }))} className={inputCls} />
          </div>
        </div>
        <label htmlFor="shelter-note" className="mt-3 block text-sm font-semibold">{t('shelter.note')}</label>
        <textarea id="shelter-note" rows={2} maxLength={300} value={form.note} placeholder={t('shelter.notePlaceholder')}
          onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
          className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-base focus:border-blue" />
      </Card>

      {waiting.length > 0 && (
        <div role="status" className="rounded-xl bg-[#FDEBD3] px-3 py-2 text-sm text-[#8A3B05]">
          <PendingSyncBadge />
          <p className="mt-1">{t('shelter.waiting')}</p>
        </div>
      )}
      {failed && (
        <div role="alert" className="rounded-xl bg-[#FBDADA] px-3 py-2 text-sm font-semibold text-[#9B1C1C]">
          <p>{failed.lastError ?? t('requests.failed')}</p>
          <button type="button" onClick={() => void retryItem(failed.clientId)} className="mt-1 inline-flex min-h-touch items-center gap-1.5 underline">
            <Icon name="sync" className="h-4 w-4" />{t('requests.retry')}
          </button>
        </div>
      )}
      {waiting.length === 0 && !failed && !dirty && lastDone && shelter.lastVerifiedAt !== null && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-[#DDF3E4] px-3 py-2 font-semibold text-[#14652F]">
          <Icon name="check" className="mt-0.5 h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1">{t('shelter.saved', { time: formatTime(shelter.lastVerifiedAt, lang) })}</span>
        </p>
      )}

      <button type="submit" disabled={!!problem} className={`${btn.primary} min-h-[56px] w-full`}>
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
  else if (!shelter) body = <Card><p className="text-sm text-muted">{t('shelter.notFound')}</p></Card>;
  else {
    const unverified = isUnverified(shelter.status, shelter.lastVerifiedAt);
    body = (
      <div className="space-y-4">
        {nudgeOutstanding(shelter) && shelter.lastNudgedAt !== null && (
          <p role="alert" className="flex items-start gap-2 rounded-xl border-2 border-amber bg-[#FFF1C2] px-3 py-3 text-base font-bold text-[#7A4F00]">
            <Icon name="megaphone" className="mt-0.5 h-5 w-5 shrink-0" />
            <span className="min-w-0 flex-1">{t('shelter.nudged', { time: formatTime(shelter.lastNudgedAt, lang) })}</span>
          </p>
        )}
        <Card aria-labelledby="sh-name">
          <div className="flex flex-wrap items-start gap-2">
            <h2 id="sh-name" className="min-w-0 flex-1 text-lg font-bold leading-snug">{pickName(lang, shelter)}</h2>
            <StatusChip kind="shelter" status={shelter.status} />
          </div>
          <p className={`mt-1 text-sm ${unverified ? 'font-semibold text-amber' : 'text-muted'}`}>
            {unverified || shelter.lastVerifiedAt === null
              ? t('shelter.notVerified')
              : t('shelter.lastVerified', { ago: relativeTime(shelter.lastVerifiedAt, Date.now(), lang) })}
          </p>
          <h3 className="mt-3 text-sm font-bold">{t('shelter.openNeeds')}</h3>
          {shelter.openNeeds.length === 0 ? (
            <p className="text-sm text-muted">{t('shelter.noNeeds')}</p>
          ) : (
            <ul className="mt-1 space-y-1 text-sm">
              {shelter.openNeeds.map((n) => (
                <li key={n.id} className="flex items-start gap-2">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber" aria-hidden="true" />
                  <span className="min-w-0 flex-1">{t('shelter.needLine', { item: n.item, qty: n.quantity })} · {relativeTime(n.createdAt, Date.now(), lang)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {/* key: re-prefill the form from the server copy after each confirmed save */}
        <Editor key={`${shelter.id}:${shelter.lastVerifiedAt ?? 0}`} shelter={shelter} onSaved={list.reload} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <NeedsLoginBanner />
      <header>
        <h1 className="text-2xl font-bold">{t('shelter.title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('shelter.subtitle')}</p>
      </header>
      {list.fromCache && list.error && <SavedCopyNote at={list.updatedAt} />}
      {body}
    </div>
  );
}
