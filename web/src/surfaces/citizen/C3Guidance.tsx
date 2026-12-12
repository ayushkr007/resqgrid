import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../api/useApi';
import type { IconName } from '../../components/Icon';
import { EmptyState, ErrorBox, IconTile, Loading, PageHeader, SavedCopyNote } from '../../components/ui';
import { groupByPhase, orderGuidance } from '../../lib/guidance';
import { useLang } from '../../lib/useLang';
import { GuidanceCard } from './GuidanceCard';
import { useActiveAlert, useResident } from './resident';

const PHASE_ICON: Record<string, IconName> = { before: 'clock', during: 'alert', after: 'check' };

/** C3 — all guidance for the active alert, grouped Before / During / After, household cards first. */
export default function C3Guidance() {
  const { t } = useTranslation();
  const lang = useLang();
  const { villageId, profile } = useResident();
  const alert = useActiveAlert(villageId);
  const groups = alert.data ? groupByPhase(orderGuidance(alert.data.guidance, lang, profile)) : [];

  return (
    <div className="space-y-5">
      <PageHeader title={t('guidance.title')} />
      {alert.fromCache && alert.error && <SavedCopyNote at={alert.updatedAt} />}
      {alert.loading && <Loading />}
      {alert.error && !alert.fromCache && <ErrorBox message={errorMessage(alert.error, t('common.offlineError'))} onRetry={alert.reload} />}
      {!alert.loading && !alert.error && groups.length === 0 && <EmptyState icon="book" title={t('guidance.empty')} />}
      {groups.map((g) => (
        <section key={g.phase} aria-labelledby={`phase-${g.phase}`} className="space-y-3">
          <h2 id={`phase-${g.phase}`} className="flex items-center gap-2.5 pt-1 text-lg font-bold text-slate-900">
            <IconTile name={PHASE_ICON[g.phase] ?? 'book'} className="h-9 w-9" />
            <span className="min-w-0 break-words">{t(`phase.${g.phase}`)}</span>
            <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />
          </h2>
          {g.items.map((o) => <GuidanceCard key={o.item.id} item={o.item} forHousehold={o.forHousehold} />)}
        </section>
      ))}
    </div>
  );
}
