import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Lang } from '@resqgrid/contracts';
import en from './en.json';
import or from './or.json';

const STORAGE_KEY = 'resqgrid-lang';

export function readStoredLang(): Lang | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'or' || v === 'en' ? v : null;
  } catch {
    return null;
  }
}

export function defaultLang(): Lang {
  return readStoredLang() ?? (import.meta.env.VITE_DEFAULT_LANG === 'en' ? 'en' : 'or');
}

/** Switches the UI language everywhere at once and remembers it on this phone. */
export function setLanguage(lang: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* storage blocked: still switch for this session */
  }
  document.documentElement.lang = lang;
  void i18n.changeLanguage(lang);
}

const initial = defaultLang();
if (typeof document !== 'undefined') document.documentElement.lang = initial;

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, or: { translation: or } },
  lng: initial,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
