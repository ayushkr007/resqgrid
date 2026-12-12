import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { SosDTO } from '@resqgrid/contracts';
import { Icon } from '../../components/Icon';
import { StatusChip } from '../../components/StatusChip';
import { useLang } from '../../lib/useLang';
import { CardTitle, PriorityBadge, SosTypeLabel, VulnChips } from './sosBits';
import { sortQueue, waiting } from './triage';

/** A2 live SOS queue: most urgent first, then longest waiting. */
export function SosQueue({ items, now }: { items: readonly SosDTO[]; now: number }) {
  const { t } = useTranslation();
  const lang = useLang();
  const rows = sortQueue(items);
  return (
    <section aria-labelledby="queue-title" className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <CardTitle
        id="queue-title"
        icon="sos"
        tone={rows.length > 0 ? 'red' : 'teal'}
        aside={rows.length > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-white motion-safe:animate-pulse" aria-hidden="true" />
            {t('queue.count', { n: rows.length })}
          </span>
        )}
      >
        {t('queue.title')}
      </CardTitle>
      {rows.length === 0 ? (
        <p className="mt-4 flex items-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-6 text-sm text-slate-600">
          <Icon name="check" className="h-4 w-4 text-emerald-700" />{t('queue.empty')}
        </p>
      ) : (
        <ol className="mt-4 max-h-[480px] space-y-2.5 overflow-y-auto pr-1 xl:max-h-[540px]">
          {rows.map((s) => (
            <li key={s.id}>
              <Link
                to={`/control/sos/${s.id}`}
                className={`group block rounded-xl border bg-white p-3 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                  s.priority === 'critical' ? 'border-red-300 border-l-4 border-l-red-600 bg-red-50/40' : s.priority === 'high' ? 'border-slate-200 border-l-4 border-l-orange-500' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <SosTypeLabel type={s.type} className="text-slate-900" />
                  <PriorityBadge priority={s.priority} />
                  <span className="ml-auto"><StatusChip kind="sos" status={s.status} /></span>
                </div>
                <p className="mt-2 text-sm text-slate-900">
                  <span className="font-semibold">{s.villageName}</span>
                  <span className="text-slate-600"> · {t('queue.people', { n: s.peopleCount })}</span>
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <VulnChips v={s.vulnerability} />
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                    <Icon name="clock" className="h-3.5 w-3.5" />
                    {t('queue.waiting', { time: waiting(s.receivedAt, now, lang) })}
                  </span>
                </div>
                <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal-700 group-hover:text-teal-800">
                  {t('queue.open')} <Icon name="chevronRight" className="h-4 w-4 transition-transform motion-safe:group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
