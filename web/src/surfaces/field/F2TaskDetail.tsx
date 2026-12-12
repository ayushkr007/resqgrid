import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { TaskDTO, TaskTo } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { PendingSyncBadge } from '../../components/PendingSyncBadge';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, FieldError, Loading, SavedCopyNote } from '../../components/ui';
import { formatDateTime, formatTime } from '../../lib/format';
import { directionsUrl } from '../../lib/geo';
import { effectiveStatus, nextActions, noteRule } from '../../lib/tasks';
import { useLang } from '../../lib/useLang';
import { NeedsLoginBanner } from '../../offline/NeedsLoginBanner';
import { enqueue, retryItem } from '../../offline/sync';
import { useOutboxKind } from '../../offline/useLive';
import { newUuid } from '../../state/session';
import { PriorityBadge } from './PriorityBadge';

const ACTION_STYLE: Record<TaskTo, string> = {
  accepted: btn.primary,
  on_the_way: btn.primary,
  reached: btn.primary,
  resolved: 'inline-flex min-h-touch items-center justify-center gap-2 rounded-xl bg-green px-4 text-base font-bold text-white disabled:opacity-60',
  needs_help: btn.secondary,
  escalated: btn.secondary,
};

function Actions({ task }: { task: TaskDTO }) {
  const { t } = useTranslation();
  const queued = useOutboxKind('task.update').filter((i) => (i.payload as { taskId: string }).taskId === task.id && i.status !== 'done');
  const waiting = queued.filter((i) => i.status !== 'failed');
  const failed = queued.find((i) => i.status === 'failed');
  const status = effectiveStatus(task.status, waiting.map((i) => (i.payload as { to: TaskTo }).to));
  const actions = nextActions(status);
  const [asking, setAsking] = useState<TaskTo | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState(false);

  async function go(to: TaskTo, withNote?: string) {
    const clientId = newUuid();
    await enqueue('task.update', { taskId: task.id, to, ...(withNote ? { note: withNote } : {}) }, clientId);
    setAsking(null);
    setNote('');
  }

  function press(to: TaskTo) {
    if (noteRule(to) === 'none') void go(to);
    else { setAsking(to); setNoteError(false); }
  }

  function save() {
    const n = note.trim();
    if (asking === 'resolved' && !n) { setNoteError(true); return; }
    void go(asking!, n || undefined);
  }

  return (
    <section aria-labelledby="actions" className="space-y-3">
      <h2 id="actions" className="text-sm font-bold uppercase tracking-wide text-muted">{t('field.task.actions')}</h2>
      {waiting.length > 0 && (
        <div className="rounded-xl bg-[#FDEBD3] px-3 py-2 text-sm text-[#8A3B05]">
          <PendingSyncBadge />
          <p className="mt-1">{t('field.task.waiting', { status: t(`status.task.${status}`) })}</p>
        </div>
      )}
      {failed && (
        <div role="alert" className="rounded-xl bg-[#FBDADA] px-3 py-2 text-sm font-semibold text-[#9B1C1C]">
          <p>{failed.lastError ?? t('requests.failed')}</p>
          <button type="button" onClick={() => void retryItem(failed.clientId)} className="mt-1 inline-flex min-h-touch items-center gap-1.5 underline">
            <Icon name="sync" className="h-4 w-4" />{t('requests.retry')}
          </button>
        </div>
      )}
      {status === 'resolved' && <p className="rounded-xl bg-[#DDF3E4] px-3 py-2 font-semibold text-[#14652F]">{t('field.task.done')}</p>}

      {asking ? (
        <div className="rounded-2xl border border-line bg-white p-3">
          <label htmlFor="note" className="block text-sm font-semibold">
            {noteRule(asking) === 'required' ? t('field.task.note') : t('field.task.noteOptional')}
          </label>
          <textarea
            id="note" rows={3} maxLength={500} value={note} placeholder={t('field.task.notePlaceholder')}
            onChange={(e) => { setNote(e.target.value); setNoteError(false); }}
            aria-describedby="note-error"
            className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-base focus:border-blue"
          />
          <FieldError id="note-error" message={noteError ? t('field.task.noteRequired') : undefined} />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setAsking(null)} className={btn.secondary}>{t('common.cancel')}</button>
            <button type="button" onClick={save} className={ACTION_STYLE[asking]}>{t(`field.task.action.${asking}`)}</button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          {actions.map((to) => (
            <button key={to} type="button" onClick={() => press(to)} className={`${ACTION_STYLE[to]} w-full`}>
              {t(`field.task.action.${to}`)}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** F2 — one task: call the resident, find them, and move the task on (works offline). */
export default function F2TaskDetail() {
  const { t } = useTranslation();
  const lang = useLang();
  const { id = '' } = useParams();
  const task = useApi((signal) => request('getTask', { params: { id }, signal }), [id], { cacheKey: `task:${id}`, pollMs: 10_000 });

  // When queued updates for this task are confirmed, fetch the task again to show the server's view.
  const doneCount = useOutboxKind('task.update').filter((i) => (i.payload as { taskId: string }).taskId === id && i.status === 'done').length;
  const seen = useRef(doneCount);
  useEffect(() => {
    if (doneCount !== seen.current) { seen.current = doneCount; task.reload(); }
  }, [doneCount, task.reload]);

  const back = (
    <Link to="/field" className={btn.link}>
      <Icon name="chevronLeft" className="h-4 w-4" />{t('field.task.back')}
    </Link>
  );

  if (task.loading) return <div>{back}<Loading /></div>;
  if (!task.data) {
    return (
      <div className="space-y-3">
        {back}
        <ErrorBox message={errorMessage(task.error, t('field.task.notFound'))} onRetry={task.reload} />
      </div>
    );
  }
  const d = task.data;
  const times: [string, number | null][] = [
    ['created', d.createdAt], ['accepted', d.acceptedAt], ['reached', d.reachedAt], ['resolved', d.resolvedAt],
  ];

  return (
    <div className="space-y-4">
      {back}
      <NeedsLoginBanner />
      {task.fromCache && task.error && <SavedCopyNote at={task.updatedAt} />}
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <PriorityBadge priority={d.priority} />
          <StatusChip kind="task" status={d.status} />
        </div>
        <h1 className="mt-2 text-xl font-bold leading-snug">{lang === 'or' ? d.titleOr : d.title}</h1>
        <p className="text-sm text-muted">{d.villageName}</p>
        <p className="text-sm text-muted">{t('field.task.assignedBy', { name: d.assignedByName })} · {t('field.task.created', { time: formatDateTime(d.createdAt, lang) })}</p>
        <div className="mt-3 grid gap-2">
          {d.callbackPhone && (
            <a href={`tel:${d.callbackPhone.replace(/[^\d+]/g, '')}`} className={`${btn.secondary} w-full`}>
              <Icon name="phone" />{t('field.task.call', { phone: d.callbackPhone })}
            </a>
          )}
          {d.location && (
            <a href={directionsUrl(d.location.lat, d.location.lng)} target="_blank" rel="noopener noreferrer" className={`${btn.secondary} w-full`}>
              <Icon name="navigate" />{t('field.task.maps')}
            </a>
          )}
        </div>
      </Card>

      <Actions task={d} />

      <Card>
        <ol className="space-y-1 text-sm">
          {times.filter(([, at]) => at !== null).map(([k, at]) => (
            <li key={k} className="flex justify-between gap-2">
              <span className="text-muted">{t(`field.task.times.${k}`)}</span>
              <span className="font-semibold">{formatTime(at!, lang)}</span>
            </li>
          ))}
        </ol>
        {d.outcomeNote && <p className="mt-2 rounded-lg bg-bg px-3 py-2 text-sm">{d.outcomeNote}</p>}
      </Card>
    </div>
  );
}
