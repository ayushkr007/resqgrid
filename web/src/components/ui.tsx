import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTime } from '../lib/format';
import { Icon, type IconName } from './Icon';

/*
 * ResQGrid design system — shared by the landing page and all 15 screens.
 * Radius: rounded-xl controls, rounded-2xl cards. Shadow: shadow-sm cards, shadow-md on hover.
 *
 * Buttons: three styles across the whole product —
 *   btn.primary   deep teal fill, white text: the main action on a screen
 *   btn.secondary white, grey border, navy text, teal icons: supporting actions
 *   btn.text      transparent teal text (with an arrow icon where it moves on): links and light actions
 * plus btn.danger (restrained red outline) for log out, cancel, escalate, and btn.sos (solid red) for the emergency SOS only.
 * All: >= 48 px tall, 2 px teal focus ring, slight lift on hover, pressed on click, faded when disabled.
 */
const base =
  'inline-flex min-h-touch select-none items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold leading-tight ' +
  'transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 ' +
  'disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none [&_svg]:shrink-0';
const lift = 'hover:-translate-y-px active:translate-y-0 motion-reduce:hover:translate-y-0';

const primary = `${base} ${lift} bg-teal-700 text-white shadow-sm shadow-teal-900/20 hover:bg-teal-800 hover:shadow-md active:bg-teal-900 active:shadow-sm`;
const secondary = `${base} ${lift} border border-slate-300 bg-white text-slate-900 shadow-sm hover:border-teal-600 hover:bg-teal-50/60 hover:shadow-md active:bg-teal-50 active:shadow-sm [&_svg]:text-teal-700`;
const text =
  'inline-flex min-h-touch min-w-touch items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-teal-700 underline-offset-4 transition-colors ' +
  'hover:text-teal-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 [&_svg]:shrink-0';

/** Shared look for buttons, so every screen uses the same targets, shapes and colours. */
export const btn = {
  primary,
  secondary,
  text,
  /** Restrained red: log out, cancel, escalate, needs help. */
  danger: `${base} ${lift} border border-red-300 bg-white text-red-700 shadow-sm hover:border-red-500 hover:bg-red-50 hover:shadow-md active:bg-red-100 [&_svg]:text-red-600`,
  /** The emergency SOS action only. */
  sos: `${base} ${lift} bg-red text-white font-bold shadow-md shadow-red-900/25 hover:bg-red-700 hover:shadow-lg active:bg-red-800`,
  /** Kept for existing call sites: same as secondary / text. */
  accent: secondary,
  link: text,
  /** Size modifier for the big touch actions (task steps, SOS, full-width submits). */
  lg: 'min-h-[56px] px-6 text-lg',
};

/** Small teal section label (as on the landing page). Odia keeps normal letter spacing so letters stay joined. */
export const eyebrow = 'text-xs font-bold uppercase tracking-[0.14em] text-teal-700 [&:lang(or)]:tracking-normal';

export const inputCls =
  'mt-1 block min-h-touch w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 transition-colors placeholder:text-slate-500 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:bg-slate-50';

export function Card({ children, className = '', as: Tag = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article'; 'aria-labelledby'?: string }) {
  return <Tag className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${className}`} {...rest}>{children}</Tag>;
}

/** Page heading used on every screen: small teal eyebrow, title, one-line context, optional actions on the right. */
const eyebrowCls = 'text-xs font-bold uppercase tracking-[0.14em] text-teal-700 [&:lang(or)]:tracking-normal';

export function PageHeader({ eyebrow, title, subtitle, actions, id }: { eyebrow?: ReactNode; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; id?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className={eyebrowCls}>{eyebrow}</p>}
        <h1 id={id} className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-[1.75rem]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Teal icon tile, the same as the landing page's feature cards. */
export function IconTile({ name, tone = 'teal', className = '' }: { name: IconName; tone?: 'teal' | 'red' | 'amber' | 'slate'; className?: string }) {
  const tones = { teal: 'bg-teal-50 text-teal-700', red: 'bg-red-50 text-red-700', amber: 'bg-amber-50 text-amber-800', slate: 'bg-slate-100 text-slate-700' };
  return (
    <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tones[tone]} ${className}`}>
      <Icon name={name} className="h-5 w-5" />
    </span>
  );
}

/** Grey placeholder bars while data loads (respects reduced motion). */
export function Skeleton({ lines = 3, className = '' }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={`space-y-2.5 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className={`h-4 rounded-md bg-slate-200/80 motion-safe:animate-pulse ${i === lines - 1 ? 'w-2/3' : 'w-full'}`} />
      ))}
    </div>
  );
}

export function Loading({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="mb-3 flex items-center gap-2 text-sm text-slate-600">
        <span className="h-4 w-4 rounded-full border-2 border-slate-200 border-t-teal-600 motion-safe:animate-spin" aria-hidden="true" />
        {label ?? t('common.loading')}
      </p>
      <Skeleton />
    </div>
  );
}

/** Friendly empty state: icon tile, message, optional action. */
export function EmptyState({ icon = 'check', title, body, action }: { icon?: IconName; title: ReactNode; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center">
      <IconTile name={icon} />
      <p className="mt-3 font-semibold text-slate-900">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-slate-600">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
      <p>{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-1 inline-flex min-h-touch items-center gap-1.5 underline">
          <Icon name="sync" className="h-4 w-4" />
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}

/** "Showing saved info from 10:42" — shown whenever a screen is using the phone's saved copy. */
export function SavedCopyNote({ at }: { at: number | null }) {
  const { t, i18n } = useTranslation();
  if (at === null) return null;
  return (
    <p role="status" className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
      <Icon name="wifiOff" className="h-3.5 w-3.5" />
      {t('common.savedCopy', { time: formatTime(at, i18n.language === 'en' ? 'en' : 'or') })}
    </p>
  );
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return <p id={id} className="mt-1 text-sm font-semibold text-red-700">{message}</p>;
}
