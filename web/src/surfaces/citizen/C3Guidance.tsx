import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../api/useApi';
import { Card, ErrorBox, Loading, SavedCopyNote } from '../../components/ui';
import { groupByPhase, orderGuidance } from '../../lib/guidance';
import { useLang } from '../../lib/useLang';
import { GuidanceCard } from './GuidanceCard';
import { useActiveAlert, useResident } from './resident';

/** C3 — all guidance for the active alert, grouped Before / During / After, household cards first. */
export default function C3Guidance() {
  const { t } = useTranslation();
  const lang = useLang();
  const { villageId, profile } = useResident();
  const alert = useActiveAlert(villageId);
  const groups = alert.data ? groupByPhase(orderGuidance(alert.data.guidance, lang, profile)) : [];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('guidance.title')}</h1>
      {alert.fromCache && alert.error && <SavedCopyNote at={alert.updatedAt} />}
      {alert.loading && <Loading />}
      {alert.error && !alert.fromCache && <ErrorBox message={errorMessage(alert.error, t('common.offlineError'))} onRetry={alert.reload} />}
      {!alert.loading && !alert.error && groups.length === 0 && <Card><p className="text-sm text-muted">{t('guidance.empty')}</p></Card>}
      {groups.map((g) => (
        <section key={g.phase} aria-labelledby={`phase-${g.phase}`} className="space-y-3">
          <h2 id={`phase-${g.phase}`} className="border-b-2 border-yellow pb-1 text-lg font-bold">{t(`phase.${g.phase}`)}</h2>
          {g.items.map((o) => <GuidanceCard key={o.item.id} item={o.item} forHousehold={o.forHousehold} />)}
        </section>
      ))}
    </div>
  );
}
