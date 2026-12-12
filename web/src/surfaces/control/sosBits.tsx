import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { SosPriority, SosSource, SosType, Vulnerability } from '@resqgrid/contracts';
import { Icon, type IconName } from '../../components/Icon';
import { IconTile } from '../../components/ui';

/** Card heading used across the control room: icon tile, title, optional content on the right. */
export function CardTitle({ id, icon, tone = 'teal', children, aside, as: Tag = 'h2' }: {
  id?: string; icon: IconName; tone?: 'teal' | 'red' | 'amber' | 'slate'; children: ReactNode; aside?: ReactNode; as?: 'h2' | 'h3';
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex min-w-0 items-center gap-3">
        <IconTile name={icon} tone={tone} />
        <Tag id={id} className="min-w-0 text-lg font-bold leading-snug tracking-tight text-slate-900">{children}</Tag>
      </div>
      {aside}
    </div>
  );
}

export const SOS_TYPE_ICON: Record<SosType, IconName> = {
  evacuation: 'navigate', medical: 'plus', food_water: 'home', trapped: 'alert', other: 'sos',
};

/** Type of help with its icon (icon is decorative; the text carries the meaning). */
export function SosTypeLabel({ type, className = '' }: { type: SosType; className?: string }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold ${className}`}>
      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-red-50 text-red-700" aria-hidden="true">
        <Icon name={SOS_TYPE_ICON[type]} className="h-3.5 w-3.5" />
      </span>
      {t(`triage.typeLabel.${type}`)}
    </span>
  );
}

const PRIORITY_LOOK: Record<SosPriority, string> = {
  critical: 'bg-red-600 text-white shadow-sm',
  high: 'bg-orange-50 text-orange-800 ring-1 ring-inset ring-orange-300',
  normal: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200',
  low: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200',
};

/** Priority as colour AND text (never colour alone). */
export function PriorityBadge({ priority }: { priority: SosPriority }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide ${PRIORITY_LOOK[priority]}`}>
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
        <span key={k} title={t(`profile.${k}`)} className="rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800 ring-1 ring-inset ring-violet-200">
          {t(`profile.${k}`)}
        </span>
      ))}
    </span>
  );
}

const SOURCE_LOOK: Record<SosSource, string> = {
  citizen_app: 'bg-sky-50 text-sky-800 ring-sky-200',
  citizen_guest: 'bg-orange-50 text-orange-800 ring-orange-200',
  volunteer_assisted: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  phone_logged: 'bg-slate-100 text-slate-700 ring-slate-200',
};

export function SourceBadge({ source }: { source: SosSource }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${SOURCE_LOOK[source]}`}>
      {t(`triage.sourceLabel.${source}`)}
    </span>
  );
}
