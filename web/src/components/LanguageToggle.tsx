import { useTranslation } from 'react-i18next';
import type { Lang } from '@resqgrid/contracts';
import { useSession } from '../state/session';

/** ଓଡ଼ିଆ | EN — changes every label at once; the choice is remembered on this phone. */
export function LanguageToggle({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const { t } = useTranslation();
  const lang = useSession((s) => s.lang);
  const setLang = useSession((s) => s.setLang);

  const options: { value: Lang; label: string; odia: boolean }[] = [
    { value: 'or', label: 'ଓଡ଼ିଆ', odia: true },
    { value: 'en', label: 'EN', odia: false },
  ];
  const frame = tone === 'dark' ? 'border-white/30' : 'border-line bg-white';

  return (
    <div role="group" aria-label={t('lang.label')} className={`inline-flex shrink-0 overflow-hidden rounded-full border ${frame}`}>
      {options.map((o) => {
        const active = lang === o.value;
        const look = active
          ? 'bg-yellow text-navy'
          : tone === 'dark' ? 'text-white hover:bg-white/10' : 'text-ink hover:bg-bg';
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            lang={o.value}
            onClick={() => setLang(o.value)}
            className={`min-h-touch min-w-touch px-2.5 text-sm font-semibold ${o.odia ? 'font-odia' : ''} ${look}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
