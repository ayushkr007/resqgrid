import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';

/**
 * Shown on anything saved on the phone but not yet confirmed by the server.
 * The app never says "Sent" until the server confirms it.
 */
export function PendingSyncBadge({ withHint = false }: { withHint?: boolean }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-orange-800 ring-1 ring-inset ring-orange-200">
        <Icon name="cloudUp" className="h-3.5 w-3.5" />
        {t('pendingSync.badge')}
      </span>
      {withHint && <span className="text-xs text-muted">{t('pendingSync.hint')}</span>}
    </span>
  );
}
