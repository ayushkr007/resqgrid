import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VillageDTO } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { ErrorBox, inputCls, Loading } from '../../components/ui';
import { pickName, useLang } from '../../lib/useLang';

/** Village search + pick. Shows "village · GP · block" so people can tell similar names apart. */
export function VillagePicker({ value, onChange, error }: { value: VillageDTO | null; onChange: (v: VillageDTO | null) => void; error?: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const id = useId();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const h = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(h);
  }, [q]);

  const villages = useApi((signal) => request('listVillages', { query: { q: debounced || undefined }, signal }), [debounced], {
    cacheKey: debounced ? undefined : 'villages',
    enabled: value === null,
  });

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-teal-600 bg-teal-50 px-3 py-2">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-teal-700">
          <Icon name="pin" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-teal-800">{t('setup.village.selected')}</p>
          <p className="break-words font-bold text-slate-900">{pickName(lang, value)}</p>
          <p className="break-words text-xs text-slate-600">{pickName(lang, value.gp)} · {pickName(lang, value.block)}</p>
        </div>
        <button type="button" onClick={() => onChange(null)} className="min-h-touch shrink-0 rounded-lg px-2 text-sm font-semibold text-teal-800 underline underline-offset-2 hover:text-teal-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
          {t('setup.village.change')}
        </button>
      </div>
    );
  }

  const list = villages.data ?? [];
  return (
    <div>
      <label htmlFor={`${id}-q`} className="block text-sm font-semibold text-slate-900">{t('setup.village.search')}</label>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 mt-0.5 h-5 w-5 -translate-y-1/2 text-slate-500" />
        <input
          id={`${id}-q`}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('setup.village.searchPlaceholder')}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          className={`${inputCls} pl-10`}
          autoComplete="off"
        />
      </div>
      {error && <p id={`${id}-err`} className="mt-1 text-sm font-semibold text-red-700">{error}</p>}
      <div className="mt-2" aria-live="polite">
        {villages.loading && <Loading />}
        {villages.error && !villages.data && <ErrorBox message={errorMessage(villages.error, t('common.offlineError'))} onRetry={villages.reload} />}
        {!villages.loading && villages.data && list.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 px-3 py-3 text-center text-sm text-slate-600">{t('setup.village.noResults')}</p>}
        <ul className="space-y-2">
          {list.slice(0, 8).map((v) => (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => onChange(v)}
                className="group flex min-h-touch w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left transition-colors hover:border-teal-600 hover:bg-teal-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                <Icon name="pin" className="h-5 w-5 shrink-0 text-slate-500 group-hover:text-teal-700" />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold text-slate-900">{pickName(lang, v)}</span>
                  <span className="block break-words text-xs text-slate-600">{pickName(lang, v.gp)} · {pickName(lang, v.block)} · {pickName(lang, v.district)}</span>
                </span>
                <Icon name="chevronRight" className="h-5 w-5 shrink-0 text-slate-400" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
