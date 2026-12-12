import type { Lang } from '@resqgrid/contracts';

/** All times shown to users are India Standard Time, whatever the device clock zone is. */
export const TIME_ZONE = 'Asia/Kolkata';

const locale = (lang: Lang) => (lang === 'or' ? 'or-IN' : 'en-IN');

/** "14:05" in IST. */
export function formatTime(ms: number, lang: Lang = 'en'): string {
  return new Intl.DateTimeFormat(locale(lang), { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(ms);
}

/** "14:05:09" in IST. */
export function formatTimeSec(ms: number, lang: Lang = 'en'): string {
  return new Intl.DateTimeFormat(locale(lang), {
    timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(ms);
}

/** "12 Dec, 14:05" in IST. */
export function formatDateTime(ms: number, lang: Lang = 'en'): string {
  return new Intl.DateTimeFormat(locale(lang), {
    timeZone: TIME_ZONE, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(ms);
}

const REL = {
  en: { now: 'just now', min: (n: number) => `${n} min ago`, hour: (n: number) => `${n} h ago`, day: (n: number) => `${n} d ago` },
  or: { now: 'ଏବେ', min: (n: number) => `${n} ମିନିଟ ପୂର୍ବରୁ`, hour: (n: number) => `${n} ଘଣ୍ଟା ପୂର୍ବରୁ`, day: (n: number) => `${n} ଦିନ ପୂର୍ବରୁ` },
} as const;

/** "5 min ago" / "୫ ମିନିଟ ପୂର୍ବରୁ" style relative time. Future times count as "just now". */
export function relativeTime(ms: number, now: number = Date.now(), lang: Lang = 'en'): string {
  const r = REL[lang];
  const sec = Math.max(0, Math.round((now - ms) / 1000));
  if (sec < 60) return r.now;
  const min = Math.floor(sec / 60);
  if (min < 60) return r.min(min);
  const h = Math.floor(min / 60);
  if (h < 24) return r.hour(h);
  return r.day(Math.floor(h / 24));
}

/** Value for <input type="datetime-local"> from epoch ms, in the device's local time. */
export function toDatetimeLocal(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Epoch ms from an <input type="datetime-local"> value (device local time). NaN when empty or invalid. */
export function fromDatetimeLocal(value: string): number {
  if (!value) return Number.NaN;
  return new Date(value).getTime();
}
