import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTime } from '../lib/format';
import { Icon } from './Icon';

/** Shared look for buttons, so every screen uses the same 48 px targets and colours. */
export const btn = {
  primary: 'inline-flex min-h-touch items-center justify-center gap-2 rounded-xl bg-navy px-4 text-base font-semibold text-white disabled:opacity-60',
  secondary: 'inline-flex min-h-touch items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-base font-semibold text-ink hover:border-navy disabled:opacity-60',
  accent: 'inline-flex min-h-touch items-center justify-center gap-2 rounded-xl bg-yellow px-4 text-base font-semibold text-navy disabled:opacity-60',
  danger: 'inline-flex min-h-touch items-center justify-center gap-2 rounded-xl bg-red px-4 text-base font-bold text-white disabled:opacity-60',
  link: 'inline-flex min-h-touch min-w-touch items-center gap-1 text-sm font-semibold text-blue underline',
};

export const inputCls = 'mt-1 block min-h-touch w-full rounded-lg border border-line bg-white px-3 text-base focus:border-blue';

export function Card({ children, className = '', as: Tag = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article'; 'aria-labelledby'?: string }) {
  return <Tag className={`rounded-2xl border border-line bg-white p-4 ${className}`} {...rest}>{children}</Tag>;
}

export function Loading({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex items-center gap-3 py-4 text-sm text-muted">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-navy" aria-hidden="true" />
      {label ?? t('common.loading')}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="rounded-xl bg-[#FBDADA] px-3 py-2 text-sm font-semibold text-[#9B1C1C]">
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
    <p role="status" className="inline-flex items-center gap-1.5 rounded-full bg-[#E3E8F2] px-2.5 py-1 text-xs font-semibold text-[#23304F]">
      <Icon name="wifiOff" className="h-3.5 w-3.5" />
      {t('common.savedCopy', { time: formatTime(at, i18n.language === 'en' ? 'en' : 'or') })}
    </p>
  );
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return <p id={id} className="mt-1 text-sm font-semibold text-[#9B1C1C]">{message}</p>;
}
