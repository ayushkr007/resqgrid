import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { AlertDTO, TaskDTO } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { PendingSyncBadge } from '../../components/PendingSyncBadge';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, EmptyState, ErrorBox, IconTile, Loading, SavedCopyNote } from '../../components/ui';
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
    <section aria-labelledby="vack" className="overflow-hidden rounded-2xl border border-red-200 bg-white shadow-sm">
      <div className="flex items-start gap-3 bg-red-600 px-4 py-3 text-white">
        <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
          <Icon name="alert" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.12em] [&:lang(or)]:tracking-normal">{t(`severity.${alert.severity}`)}</p>
          <p className="mt-0.5 break-words font-bold leading-snug">{lang === 'or' ? alert.titleOr : alert.title}</p>
        </div>
      </div>
      <div className="p-4">
        <h2 id="vack" className="break-words font-bold leading-snug text-slate-900">{t('field.ack.title', { village: villageName })}</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">{t('field.ack.body')}</p>
        {ack && waiting ? (
          <div className="mt-3"><PendingSyncBadge withHint /></div>
        ) : ack && item?.status === 'failed' ? (
          <button type="button" onClick={() => void retryItem(ack.clientId)} className={`${btn.secondary} mt-3 w-full`}>
            <Icon name="sync" className="h-4 w-4" />{t('requests.retry')}
          </button>
        ) : ack ? (
          <p role="status" className="mt-3 flex min-h-touch items-center justify-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-center font-bold text-emerald-800 ring-1 ring-inset ring-emerald-200">
            <Icon name="check" className="h-5 w-5 shrink-0" />{t('field.ack.done', { time: formatTime(item?.doneAt ?? ack.at, lang) })}
          </p>
        ) : (
          <button type="button" onClick={confirm} className={`${btn.primary} mt-3 min-h-[52px] w-full`}>
            <Icon name="check" />{t('field.ack.button')}
          </button>
        )}
        {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
      </div>
    </section>
  );
}

/** Left rail colour per priority: red only for critical. */
const RAIL: Record<TaskDTO['priority'], string> = {
  critical: 'bg-red-600',
  high: 'bg-orange-500',
  normal: 'bg-teal-600',
  low: 'bg-slate-300',
};

function TaskRow({ task }: { task: TaskDTO }) {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <li>
      <Link
        to={`/field/task/${encodeURIComponent(task.id)}`}
        className={`group relative flex min-h-touch items-start gap-3 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 pl-5 shadow-sm transition motion-safe:duration-150 hover:border-teal-600 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2`}
      >
        <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1.5 ${RAIL[task.priority]}`} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <PriorityBadge priority={task.priority} />
            <StatusChip kind="task" status={task.status} />
          </div>
          <p className="mt-2 break-words font-bold leading-snug text-slate-900">{lang === 'or' ? task.titleOr : task.title}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-slate-600">
            <Icon name="pin" className="h-4 w-4 shrink-0 text-teal-700" />
            <span className="min-w-0 break-words">{task.villageName} · {relativeTime(task.createdAt, Date.now(), lang)}</span>
          </p>
        </div>
        <Icon name="chevronRight" className="mt-1 h-5 w-5 shrink-0 text-slate-400 transition-colors group-hover:text-teal-700" />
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
      <h2 id="sent" className="text-xs font-bold uppercase tracking-[0.14em] [&:lang(or)]:tracking-normal text-teal-700">{t('field.sentTitle')}</h2>
      <ul className="space-y-2">
        {mine.map(({ req, item }) => (
          <li key={req.clientId} className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm">
            <span className="font-semibold text-slate-900">{t(`sos.type.${req.type}`)}</span>
            <span className="text-slate-600">· {t('requests.people', { count: req.peopleCount })} · {formatTime(req.createdAt, lang)}</span>
            <span className="ml-auto">
              {item?.status === 'done' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
                  <Icon name="check" className="h-3.5 w-3.5" />{t('field.sent')}
                </span>
              ) : item?.status === 'failed' ? (
                <button type="button" onClick={() => void retryItem(req.clientId)} className="inline-flex min-h-touch items-center gap-1 text-xs font-semibold text-red-700 underline">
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
      <IconTile name="shelter" />
      <h1 className="mt-3 break-words text-xl font-bold tracking-tight text-slate-900">{t('field.shelterManager.title')}</h1>
      <p className="mt-1 text-sm leading-relaxed text-slate-600">{t('field.shelterManager.body')}</p>
      <Link to="/field/shelter" className={`${btn.primary} mt-4 w-full`}>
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
        <p className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"><Icon name="check" className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1 break-words">{t('field.ack.noAlert')}</span>
        </p>
      ) : null}

      <section aria-labelledby="tasks" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <IconTile name="tasks" />
            <h1 id="tasks" className="min-w-0 break-words text-2xl font-bold tracking-tight text-slate-900">{t('field.tasks.title')}</h1>
            {tasks.data && tasks.data.length > 0 && (
              <span aria-hidden="true" className="inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-teal-700 px-2 text-xs font-bold text-white">{tasks.data.length}</span>
            )}
          </div>
          {tasks.fromCache && tasks.error && <SavedCopyNote at={tasks.updatedAt} />}
        </div>
        {tasks.loading ? (
          <Loading />
        ) : !tasks.data ? (
          <ErrorBox message={errorMessage(tasks.error, t('common.offlineError'))} onRetry={tasks.reload} />
        ) : tasks.data.length === 0 ? (
          <EmptyState icon="check" title={t('field.tasks.empty')} />
        ) : (
          <ul className="space-y-3">{sortTasks(tasks.data).map((task) => <TaskRow key={task.id} task={task} />)}</ul>
        )}
      </section>

      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <Link to="/field/sos" className={`${btn.sos} ${btn.lg} w-full`}>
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
