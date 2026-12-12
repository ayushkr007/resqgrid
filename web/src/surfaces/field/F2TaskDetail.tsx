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

/** Every forward step is the same big primary button; asking for help is the restrained red outline. */
const ACTION_STYLE: Record<TaskTo, string> = {
  accepted: `${btn.primary} ${btn.lg}`,
  on_the_way: `${btn.primary} ${btn.lg}`,
  reached: `${btn.primary} ${btn.lg}`,
  resolved: `${btn.primary} ${btn.lg}`,
  needs_help: btn.danger,
  escalated: btn.danger,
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
    <section aria-labelledby="actions" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 id="actions" className="text-xs font-bold uppercase tracking-[0.14em] [&:lang(or)]:tracking-normal text-teal-700">{t('field.task.actions')}</h2>
      {waiting.length > 0 && (
        <div className="rounded-xl bg-orange-50 px-3 py-2 text-sm text-orange-800 ring-1 ring-inset ring-orange-200">
          <PendingSyncBadge />
          <p className="mt-1">{t('field.task.waiting', { status: t(`status.task.${status}`) })}</p>
        </div>
      )}
      {failed && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
          <p>{failed.lastError ?? t('requests.failed')}</p>
          <button type="button" onClick={() => void retryItem(failed.clientId)} className="mt-1 inline-flex min-h-touch items-center gap-1.5 underline">
            <Icon name="sync" className="h-4 w-4" />{t('requests.retry')}
          </button>
        </div>
      )}
      {status === 'resolved' && (
        <p className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-3 font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
          <Icon name="check" className="mt-0.5 h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1 break-words">{t('field.task.done')}</span>
        </p>
      )}

      {asking ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <label htmlFor="note" className="block text-sm font-semibold text-slate-900">
            {noteRule(asking) === 'required' ? t('field.task.note') : t('field.task.noteOptional')}
          </label>
          <textarea
            id="note" rows={3} maxLength={500} value={note} placeholder={t('field.task.notePlaceholder')}
            onChange={(e) => { setNote(e.target.value); setNoteError(false); }}
            aria-describedby="note-error"
            className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 transition-colors placeholder:text-slate-500 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
          <FieldError id="note-error" message={noteError ? t('field.task.noteRequired') : undefined} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setAsking(null)} className={`${btn.secondary} ${btn.lg}`}>{t('common.cancel')}</button>
            <button type="button" onClick={save} className={ACTION_STYLE[asking]}>{t(`field.task.action.${asking}`)}</button>
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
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
      <Card className={`border-t-4 ${d.priority === 'critical' ? 'border-t-red-600' : d.priority === 'high' ? 'border-t-orange-500' : 'border-t-teal-600'}`}>
        <div className="flex flex-wrap items-center gap-2">
          <PriorityBadge priority={d.priority} />
          <StatusChip kind="task" status={d.status} />
        </div>
        <h1 className="mt-3 break-words text-xl font-bold leading-snug tracking-tight text-slate-900">{lang === 'or' ? d.titleOr : d.title}</h1>
        <ul className="mt-2 space-y-1.5 text-sm text-slate-600">
          <li className="flex items-start gap-2">
            <Icon name="pin" className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
            <span className="min-w-0 flex-1 break-words font-semibold text-slate-800">{d.villageName}</span>
          </li>
          <li className="flex items-start gap-2">
            <Icon name="user" className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
            <span className="min-w-0 flex-1 break-words">{t('field.task.assignedBy', { name: d.assignedByName })} · {t('field.task.created', { time: formatDateTime(d.createdAt, lang) })}</span>
          </li>
        </ul>
        <div className="mt-4 grid gap-2">
          {d.callbackPhone && (
            <a href={`tel:${d.callbackPhone.replace(/[^\d+]/g, '')}`} className={`${btn.accent} w-full`}>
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
        <ol className="relative space-y-3 text-sm">
          <span aria-hidden="true" className="absolute bottom-2 left-[5px] top-2 w-px bg-slate-200" />
          {times.filter(([, at]) => at !== null).map(([k, at]) => (
            <li key={k} className="relative flex items-center justify-between gap-2 pl-6">
              <span aria-hidden="true" className={`absolute left-0 top-1/2 h-[11px] w-[11px] -translate-y-1/2 rounded-full ring-2 ring-white ${k === 'resolved' ? 'bg-emerald-600' : 'bg-teal-600'}`} />
              <span className="min-w-0 break-words text-slate-600">{t(`field.task.times.${k}`)}</span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-900">{formatTime(at!, lang)}</span>
            </li>
          ))}
        </ol>
        {d.outcomeNote && <p className="mt-3 break-words rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-800 ring-1 ring-inset ring-slate-200">{d.outcomeNote}</p>}
      </Card>
    </div>
  );
}
