import { useTranslation } from 'react-i18next';
import { STATUS_TONES, TONES, statusLabelKey, type StatusKind } from './statusStyles';

/** One coloured label for every status in the app, so a colour means the same thing everywhere. */
export function StatusChip({ kind, status }: { kind: StatusKind; status: string }) {
  const { t } = useTranslation();
  const tone = STATUS_TONES[kind][status] ?? 'neutral';
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>
      {t(statusLabelKey(kind, status), { defaultValue: status })}
    </span>
  );
}
