import { useTranslation } from 'react-i18next';
import { useNetwork } from '../state/network';
import { Icon } from './Icon';

function hhmm(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Online / Offline — showing saved info / Syncing N items…, plus the last sync time. */
export function ConnectivityChip({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const { t } = useTranslation();
  const { online, pendingCount, lastSyncedAt, offlineReady } = useNetwork();

  const state = !online ? 'offline' : pendingCount > 0 ? 'syncing' : 'online';
  const label =
    state === 'offline'
      ? pendingCount > 0 ? t('offline.waiting', { count: pendingCount }) : t('net.offline')
      : state === 'syncing' ? t('net.syncing', { count: pendingCount }) : t('net.online');
  const style = {
    online: 'bg-[#DDF3E4] text-[#14652F]',
    syncing: 'bg-[#FFF1C2] text-[#7A4F00]',
    offline: 'bg-[#E3E8F2] text-[#23304F]',
  }[state];
  const icon = state === 'offline' ? 'wifiOff' : state === 'syncing' ? 'sync' : 'wifi';

  return (
    <div className="flex min-w-0 flex-col items-start" role="status" aria-live="polite">
      <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>
        <Icon name={icon} className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{label}</span>
      </span>
      {lastSyncedAt !== null ? (
        <span className={`mt-0.5 text-[11px] ${tone === 'dark' ? 'text-[#B8C2DA]' : 'text-muted'}`}>
          {t('net.lastSynced', { time: hhmm(lastSyncedAt) })}
        </span>
      ) : online && offlineReady ? (
        // Tells the user (and the demo presenter) it is now safe to lose the network.
        <span className={`mt-0.5 text-[11px] ${tone === 'dark' ? 'text-[#B8C2DA]' : 'text-muted'}`}>
          ✓ {t('net.offlineReady')}
        </span>
      ) : null}
    </div>
  );
}
