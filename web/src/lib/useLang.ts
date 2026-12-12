import { useTranslation } from 'react-i18next';
import type { Lang } from '@resqgrid/contracts';

/** The current UI language as a contracts Lang. */
export function useLang(): Lang {
  const { i18n } = useTranslation();
  return i18n.language === 'en' ? 'en' : 'or';
}

/** Picks the name in the current language. */
export const pickName = (lang: Lang, x: { name: string; nameOr: string }): string => (lang === 'or' ? x.nameOr : x.name);
