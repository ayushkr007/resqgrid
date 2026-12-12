import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { AlertDTO, TaskDTO } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { PendingSyncBadge } from '../../components/PendingSyncBadge';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, Loading, SavedCopyNote } from '../../components/ui';
import { formatTime, relativeTime } from '../../lib/format';
import { browserStore, getAck, saveAck } from '../../lib/storage';
import { sortTasks } from '../../lib/tasks';
import { pickName, useLang } from '../../lib/useLang';
import { NeedsLoginBanner } from '../../offline/NeedsLoginBanner';
import { enqueue, retryItem } from '../../offline/sync';
import { useMyRequests, useOutboxItem } from '../../offline/useLive';
import { newUuid, useSession } from '../../state/session';
import { PriorityBadge } from './PriorityBadge';

const store = browserStore('local');
/** Volunteer confirmations are kept apart from a citizen's own acknowledgement on a shared phone. */
const ackKey = (alertId: string) => `vol:${alertId}`;

function VillageAck({ alert, villageId, villageName }: { alert: AlertDTO; villageId: string; villageName: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const [ack, setAck] = useState(() => getAck(store, ackKey(alert.id)));
  const [error, setError] = useState<string | null>(null);
  const item = useOutboxItem(ack?.clientId);
  const waiting = item?.status === 'pending' || item?.status === 'syncing';

  async function confirm() {
    setError(null);
    const clientId = ack?.clientId ?? newUuid();
    try {
      const at = Date.now();
      await enqueue('ack.confirm', { clientId, alertId: alert.id, villageId, source: 'volunteer' }, clientId);
      saveAck(store, ackKey(alert.id), at, clientId);
      setAck({ at, clientId });
    } catch (e) {
      setError(errorMessage(e, t('home.alert.ackFailed')));
    }
  }

  return (
    <section aria-labelledby="vack" className="overflow-hidden rounded-2xl border-2 border-red bg-white">
      <div className="bg-red p-3 text-white">
        <p className="text-xs font-bold uppercase tracking-wide">{t(`severity.${alert.severity}`)}</p>
        <p className="font-bold leading-snug">{lang === 'or' ? alert.titleOr : alert.title}</p>
      </div>
      <div className="p-3">
        <h2 id="vack" className="font-bold">{t('field.ack.title', { village: villageName })}</h2>
        <p className="text-sm text-muted">{t('field.ack.body')}</p>
        {ack && waiting ? (
          <div className="mt-2"><PendingSyncBadge withHint /></div>
        ) : ack && item?.status === 'failed' ? (
          <button type="button" onClick={() => void retryItem(ack.clientId)} className={`${btn.secondary} mt-2 w-full`}>
            <Icon name="sync" className="h-4 w-4" />{t('requests.retry')}
          </button>
        ) : ack ? (
          <p role="status" className="mt-2 flex min-h-touch items-center justify-center gap-2 rounded-xl bg-[#DDF3E4] px-3 font-bold text-[#14652F]">
            <Icon name="check" />{t('field.ack.done', { time: formatTime(item?.doneAt ?? ack.at, lang) })}
          </p>
        ) : (
          <button type="button" onClick={confirm} className={`${btn.primary} mt-2 w-full`}>
            <Icon name="check" />{t('field.ack.button')}
          </button>
        )}
        {error && <p role="alert" className="mt-2 text-sm font-semibold text-[#9B1C1C]">{error}</p>}
      </div>
    </section>
  );
}

function TaskRow({ task }: { task: TaskDTO }) {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <li>
      <Link to={`/field/task/${encodeURIComponent(task.id)}`} className="flex min-h-touch items-start gap-3 rounded-2xl border border-line bg-white p-3 hover:border-navy">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <PriorityBadge priority={task.priority} />
            <StatusChip kind="task" status={task.status} />
          </div>
          <p className="mt-1 font-bold leading-snug">{lang === 'or' ? task.titleOr : task.title}</p>
          <p className="text-sm text-muted">{task.villageName} · {relativeTime(task.createdAt, Date.now(), lang)}</p>
        </div>
        <Icon name="chevronRight" className="mt-1 h-5 w-5 shrink-0 text-muted" />
      </Link>
    </li>
  );
}

/** Requests this volunteer sent for residents (they cannot read /sos/mine, so status is the phone's). */
function SentForResidents() {
  const { t } = useTranslation();
  const lang = useLang();
  const mine = useMyRequests().filter((r) => r.req.by === 'volunteer').slice(0, 5);
  if (mine.length === 0) return null;
  return (
    <section aria-labelledby="sent" className="space-y-2">
      <h2 id="sent" className="text-sm font-bold uppercase tracking-wide text-muted">{t('field.sentTitle')}</h2>
      <ul className="space-y-2">
        {mine.map(({ req, item }) => (
          <li key={req.clientId} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm">
            <span className="font-semibold">{t(`sos.type.${req.type}`)}</span>
            <span className="text-muted">· {t('requests.people', { count: req.peopleCount })} · {formatTime(req.createdAt, lang)}</span>
            <span className="ml-auto">
              {item?.status === 'done' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#DDF3E4] px-2.5 py-0.5 text-xs font-semibold text-[#14652F]">
                  <Icon name="check" className="h-3.5 w-3.5" />{t('field.sent')}
                </span>
              ) : item?.status === 'failed' ? (
                <button type="button" onClick={() => void retryItem(req.clientId)} className="inline-flex min-h-touch items-center gap-1 text-xs font-semibold text-[#9B1C1C] underline">
                  <Icon name="sync" className="h-3.5 w-3.5" />{t('requests.retry')}
                </button>
              ) : (
                <PendingSyncBadge />
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ShelterManagerHome() {
  const { t } = useTranslation();
  return (
    <Card>
      <h1 className="text-xl font-bold">{t('field.shelterManager.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t('field.shelterManager.body')}</p>
      <Link to="/field/shelter" className={`${btn.primary} mt-3 w-full`}>
        <Icon name="shelter" />{t('field.shelterManager.open')}
      </Link>
    </Card>
  );
}

/** F1 — volunteer home: confirm the warning for the village, my tasks, help for a resident. */
export default function F1FieldHome() {
  const { t } = useTranslation();
  const lang = useLang();
  const staff = useSession((s) => s.staff);
  const villageId = staff?.jurisdiction.type === 'village' ? staff.jurisdiction.id : null;
  const isVolunteer = staff?.role === 'volunteer';

  const alert = useApi(
    (signal) => request('activeAlert', { query: { villageId: villageId! }, signal }),
    [villageId],
    { cacheKey: villageId ? `alert:${villageId}` : undefined, enabled: isVolunteer && !!villageId, pollMs: 60_000 },
  );
  const tasks = useApi((signal) => request('myTasks', { signal }), [], { cacheKey: 'myTasks', enabled: isVolunteer, pollMs: 10_000 });
  const villages = useApi((signal) => request('listVillages', { query: {}, signal }), [], { cacheKey: 'villages', enabled: isVolunteer });
  const village = villages.data?.find((v) => v.id === villageId);
  const villageName = village ? pickName(lang, village) : staff?.jurisdiction.name ?? '';

  if (!isVolunteer) return <ShelterManagerHome />;

  return (
    <div className="space-y-5">
      <NeedsLoginBanner />
      {alert.data && villageId ? (
        <VillageAck key={alert.data.id} alert={alert.data} villageId={villageId} villageName={villageName} />
      ) : !alert.loading && !alert.error ? (
        <p className="rounded-xl bg-[#E3E8F2] px-3 py-2 text-sm font-semibold text-[#23304F]">{t('field.ack.noAlert')}</p>
      ) : null}

      <section aria-labelledby="tasks" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h1 id="tasks" className="text-xl font-bold">{t('field.tasks.title')}</h1>
          {tasks.fromCache && tasks.error && <SavedCopyNote at={tasks.updatedAt} />}
        </div>
        {tasks.loading ? (
          <Loading />
        ) : !tasks.data ? (
          <ErrorBox message={errorMessage(tasks.error, t('common.offlineError'))} onRetry={tasks.reload} />
        ) : tasks.data.length === 0 ? (
          <p className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">{t('field.tasks.empty')}</p>
        ) : (
          <ul className="space-y-2">{sortTasks(tasks.data).map((task) => <TaskRow key={task.id} task={task} />)}</ul>
        )}
      </section>

      <div className="grid gap-2">
        <Link to="/field/sos" className={`${btn.danger} min-h-[56px] w-full`}>
          <Icon name="sos" />{t('field.requestHelp')}
        </Link>
        <Link to="/field/register-resident" className={`${btn.secondary} w-full`}>
          <Icon name="userPlus" />{t('field.registerResident')}
        </Link>
      </div>

      <SentForResidents />
    </div>
  );
}
