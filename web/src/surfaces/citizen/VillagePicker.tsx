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
      <div className="flex items-center gap-3 rounded-xl border-2 border-navy bg-white px-3 py-2">
        <Icon name="pin" className="h-5 w-5 shrink-0 text-navy" />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">{t('setup.village.selected')}</p>
          <p className="font-semibold">{pickName(lang, value)}</p>
          <p className="text-xs text-muted">{pickName(lang, value.gp)} · {pickName(lang, value.block)}</p>
        </div>
        <button type="button" onClick={() => onChange(null)} className="min-h-touch shrink-0 px-2 text-sm font-semibold text-blue underline">
          {t('setup.village.change')}
        </button>
      </div>
    );
  }

  const list = villages.data ?? [];
  return (
    <div>
      <label htmlFor={`${id}-q`} className="block text-sm font-semibold">{t('setup.village.search')}</label>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 mt-0.5 h-5 w-5 -translate-y-1/2 text-muted" />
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
      {error && <p id={`${id}-err`} className="mt-1 text-sm font-semibold text-[#9B1C1C]">{error}</p>}
      <div className="mt-2" aria-live="polite">
        {villages.loading && <Loading />}
        {villages.error && !villages.data && <ErrorBox message={errorMessage(villages.error, t('common.offlineError'))} onRetry={villages.reload} />}
        {!villages.loading && villages.data && list.length === 0 && <p className="py-2 text-sm text-muted">{t('setup.village.noResults')}</p>}
        <ul className="space-y-2">
          {list.slice(0, 8).map((v) => (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => onChange(v)}
                className="flex min-h-touch w-full items-center gap-3 rounded-xl border border-line bg-white px-3 py-2 text-left hover:border-navy"
              >
                <Icon name="pin" className="h-5 w-5 shrink-0 text-muted" />
                <span className="min-w-0">
                  <span className="block font-semibold">{pickName(lang, v)}</span>
                  <span className="block text-xs text-muted">{pickName(lang, v.gp)} · {pickName(lang, v.block)} · {pickName(lang, v.district)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
