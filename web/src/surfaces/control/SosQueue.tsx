import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { SosDTO } from '@resqgrid/contracts';
import { Icon } from '../../components/Icon';
import { StatusChip } from '../../components/StatusChip';
import { useLang } from '../../lib/useLang';
import { PriorityBadge, SosTypeLabel, VulnChips } from './sosBits';
import { sortQueue, waiting } from './triage';

/** A2 live SOS queue: most urgent first, then longest waiting. */
export function SosQueue({ items, now }: { items: readonly SosDTO[]; now: number }) {
  const { t } = useTranslation();
  const lang = useLang();
  const rows = sortQueue(items);
  return (
    <section aria-labelledby="queue-title" className="flex min-w-0 flex-col rounded-2xl border border-line bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="queue-title" className="text-lg font-bold">{t('queue.title')}</h2>
        {rows.length > 0 && <span className="rounded-full bg-red px-2.5 py-0.5 text-xs font-bold text-white">{t('queue.count', { n: rows.length })}</span>}
      </div>
      {rows.length === 0 ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted"><Icon name="check" className="h-4 w-4" />{t('queue.empty')}</p>
      ) : (
        <ol className="mt-3 max-h-[460px] space-y-2 overflow-y-auto pr-1">
          {rows.map((s) => (
            <li key={s.id}>
              <Link
                to={`/control/sos/${s.id}`}
                className={`block rounded-xl border p-3 hover:border-navy focus:border-navy ${s.priority === 'critical' ? 'border-red' : 'border-line'}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <SosTypeLabel type={s.type} />
                  <PriorityBadge priority={s.priority} />
                  <span className="ml-auto"><StatusChip kind="sos" status={s.status} /></span>
                </div>
                <p className="mt-1 text-sm">
                  <span className="font-semibold">{s.villageName}</span>
                  <span className="text-muted"> · {t('queue.people', { n: s.peopleCount })}</span>
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <VulnChips v={s.vulnerability} />
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted">
                    <Icon name="clock" className="h-3.5 w-3.5" />
                    {t('queue.waiting', { time: waiting(s.receivedAt, now, lang) })}
                  </span>
                </div>
                <span className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-blue">
                  {t('queue.open')} <Icon name="chevronRight" className="h-4 w-4" />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
