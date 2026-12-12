import { useTranslation } from 'react-i18next';
import type { SosPriority } from '@resqgrid/contracts';

/**
 * Priority shown in words and tint, in the same chip shape as StatusChip.
 * Red only for critical (danger), orange for high; every pair passes 4.5:1.
 */
const STYLE: Record<SosPriority, string> = {
  critical: 'bg-red-50 text-red-700 ring-red-300',
  high: 'bg-orange-50 text-orange-800 ring-orange-200',
  normal: 'bg-slate-100 text-slate-700 ring-slate-200',
  low: 'bg-slate-100 text-slate-600 ring-slate-200',
};
const DOT: Record<SosPriority, string> = {
  critical: 'bg-red-600',
  high: 'bg-orange-500',
  normal: 'bg-slate-400',
  low: 'bg-slate-300',
};

export function PriorityBadge({ priority }: { priority: SosPriority }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide ring-1 ring-inset ${STYLE[priority]}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[priority]}`} />
      {t(`field.priority.${priority}`)}
    </span>
  );
}
