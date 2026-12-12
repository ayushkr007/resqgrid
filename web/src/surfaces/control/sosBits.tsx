import { useTranslation } from 'react-i18next';
import type { SosPriority, SosSource, SosType, Vulnerability } from '@resqgrid/contracts';
import { Icon, type IconName } from '../../components/Icon';

export const SOS_TYPE_ICON: Record<SosType, IconName> = {
  evacuation: 'navigate', medical: 'plus', food_water: 'home', trapped: 'alert', other: 'sos',
};

/** Type of help with its icon (icon is decorative; the text carries the meaning). */
export function SosTypeLabel({ type, className = '' }: { type: SosType; className?: string }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold ${className}`}>
      <Icon name={SOS_TYPE_ICON[type]} className="h-4 w-4 shrink-0 text-red" />
      {t(`triage.typeLabel.${type}`)}
    </span>
  );
}

const PRIORITY_LOOK: Record<SosPriority, string> = {
  critical: 'bg-red text-white',
  high: 'bg-[#FDEBD3] text-[#8A3B05] ring-1 ring-[#8A3B05]',
  normal: 'bg-[#E3E8F2] text-[#23304F]',
  low: 'bg-[#EEF0F4] text-[#4A5675]',
};

/** Priority as colour AND text (never colour alone). */
export function PriorityBadge({ priority }: { priority: SosPriority }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${PRIORITY_LOOK[priority]}`}>
      {t(`triage.priority.${priority}`)}
    </span>
  );
}

const VULN_KEYS = ['elderly', 'disability', 'pregnant', 'children'] as const;

/** Vulnerable people present, as short text chips (full label as tooltip and for screen readers). */
export function VulnChips({ v, empty }: { v: Vulnerability; empty?: string }) {
  const { t } = useTranslation();
  const on = VULN_KEYS.filter((k) => v[k]);
  if (on.length === 0) return empty ? <span className="text-sm text-muted">{empty}</span> : null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {on.map((k) => (
        <span key={k} title={t(`profile.${k}`)} className="rounded-md bg-[#E6E1FF] px-1.5 py-0.5 text-xs font-semibold text-[#4C1D95]">
          {t(`profile.${k}`)}
        </span>
      ))}
    </span>
  );
}

const SOURCE_LOOK: Record<SosSource, string> = {
  citizen_app: 'bg-[#DCEBFF] text-[#1E40AF]',
  citizen_guest: 'bg-[#FDEBD3] text-[#8A3B05]',
  volunteer_assisted: 'bg-[#DDF3E4] text-[#14652F]',
  phone_logged: 'bg-[#E3E8F2] text-[#23304F]',
};

export function SourceBadge({ source }: { source: SosSource }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${SOURCE_LOOK[source]}`}>
      {t(`triage.sourceLabel.${source}`)}
    </span>
  );
}
