import { useTranslation } from 'react-i18next';
import type { SosPriority } from '@resqgrid/contracts';

/** Priority shown in words and tint; red only for critical (danger), amber for high. */
const STYLE: Record<SosPriority, string> = {
  critical: 'bg-red text-white',
  high: 'bg-[#FDEBD3] text-[#8A3B05]',
  normal: 'bg-[#E3E8F2] text-[#23304F]',
  low: 'bg-[#EEF0F4] text-[#4A5675]',
};

export function PriorityBadge({ priority }: { priority: SosPriority }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide ${STYLE[priority]}`}>
      {t(`field.priority.${priority}`)}
    </span>
  );
}
