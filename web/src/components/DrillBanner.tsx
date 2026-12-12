import { useTranslation } from 'react-i18next';
import en from '../i18n/en.json';
import or from '../i18n/or.json';
import { Icon } from './Icon';

/**
 * Always visible, cannot be dismissed. Shows both languages so nobody mistakes the drill
 * for a real government warning, whatever language the app is in.
 */
export function DrillBanner() {
  const { i18n } = useTranslation();
  const primary = i18n.language === 'en' ? en.drill.banner : or.drill.banner;
  const secondary = i18n.language === 'en' ? or.drill.banner : en.drill.banner;
  return (
    <div role="note" className="flex items-start justify-center gap-2 bg-yellow px-4 py-1.5 text-center text-ink">
      <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
      <p className="min-w-0 text-[13px] font-bold leading-snug">
        {primary}
        <span className="block text-xs font-semibold opacity-80">{secondary}</span>
      </p>
    </div>
  );
}
