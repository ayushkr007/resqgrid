import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ALERT_SEVERITY, CreateAlertReq, PHASE, PROFILE_KEY,
  type AlertDTO, type AlertStatus, type Role,
} from '@resqgrid/contracts';
import { ApiError, request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, FieldError, IconTile, inputCls, Loading, PageHeader } from '../../components/ui';
import {
  aiSummary, approveBlocked, blankForm, emptyRow, formFromAlert, hasErrors, isBlankRow, reviewRequests,
  rowsFromGuidance, toRequest, validateForm,
  type AlertForm, type FormErrors, type GuidanceRow,
} from '../../lib/composer';
import { formatDateTime } from '../../lib/format';
import { checkState, toggleNode, toTree, type TreeNode } from '../../lib/targetTree';
import { pickName, useLang } from '../../lib/useLang';
import { useSession } from '../../state/session';
import { CardTitle } from './sosBits';

const DRAFTERS: readonly Role[] = ['deoc_officer', 'collector'];

// ── stepper ──────────────────────────────────────────────────────────────────
function Stepper({ status }: { status: AlertStatus | null }) {
  const { t } = useTranslation();
  const steps = ['draft', 'approved', 'published'] as const;
  const reached = status === 'published' || status === 'superseded' ? 2 : status === 'approved' ? 1 : status === 'draft' ? 0 : -1;
  return (
    <ol className="flex flex-wrap items-center gap-y-3" aria-label="Status">
      {steps.map((s, i) => {
        const done = i <= reached;
        const current = i === reached;
        return (
          <li key={s} className="flex flex-1 items-center gap-2">
            <span
              aria-current={current ? 'step' : undefined}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-sm font-semibold transition-colors ${
                current ? 'bg-teal-700 text-white shadow-sm' : done ? 'bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200' : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-300'
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                  current ? 'bg-white/20' : done ? 'bg-teal-700 text-white' : 'border-2 border-dashed border-slate-300'
                }`}
              >
                {done && <Icon name="check" className="h-4 w-4" />}
              </span>
              {t(`status.alert.${s}`)}
            </span>
            {i < steps.length - 1 && (
              <span aria-hidden="true" className={`mx-1 hidden h-0.5 min-w-[1.5rem] flex-1 rounded-full sm:block ${i < reached ? 'bg-teal-600' : 'bg-slate-200'}`} />
            )}
          </li>
        );
      })}
      {status === 'cancelled' && <li className="ml-2"><StatusChip kind="alert" status="cancelled" /></li>}
    </ol>
  );
}

// ── target tree ──────────────────────────────────────────────────────────────
type Level = 'district' | 'block' | 'gp' | 'village';
const LEVEL_BADGE: Record<Level, string> = {
  district: 'bg-teal-700 text-white',
  block: 'bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-200',
  gp: 'bg-violet-50 text-violet-800 ring-1 ring-inset ring-violet-200',
  village: 'bg-slate-100 text-slate-700',
};
const LEVEL_ROW: Record<Level, string> = {
  district: 'bg-teal-50/70 font-bold text-slate-900',
  block: 'font-semibold text-slate-900',
  gp: 'font-medium text-slate-900',
  village: 'text-slate-800',
};

function TreeRow({ node, depth, selected, onToggle, disabled }: {
  node: TreeNode; depth: number; selected: ReadonlySet<string>; onToggle: (n: TreeNode) => void; disabled: boolean;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const ref = useRef<HTMLInputElement>(null);
  const state = checkState(node, selected);
  const hasKids = node.children.length > 0;
  const level: Level = !hasKids ? 'village' : depth === 0 ? 'district' : depth === 1 ? 'block' : 'gp';
  const [open, setOpen] = useState(depth < 3);
  const name = pickName(lang, node);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'some';
  }, [state]);
  return (
    <li>
      <div className={`flex items-center gap-1 rounded-lg ${LEVEL_ROW[level]}`}>
        {hasKids ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? t('composer.collapse', { name }) : t('composer.expand', { name })}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            <Icon name="chevronRight" className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`} />
          </button>
        ) : (
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-slate-400" aria-hidden="true"><Icon name="pin" className="h-4 w-4" /></span>
        )}
        <label className="flex min-h-touch min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg pr-2 transition-colors hover:bg-white">
          <input
            ref={ref}
            type="checkbox"
            checked={state === 'all'}
            aria-checked={state === 'some' ? 'mixed' : state === 'all'}
            onChange={() => onToggle(node)}
            disabled={disabled}
            className="h-5 w-5 shrink-0 accent-teal-700"
          />
          <span className="min-w-0 flex-1 break-words">{name}</span>
          {level !== 'village' && (
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${LEVEL_BADGE[level]}`}>{t(`timeline.areaType.${level}`)}</span>
          )}
        </label>
      </div>
      {hasKids && open && (
        <ul className="ml-[21px] border-l border-slate-200 pl-2">
          {node.children.map((c) => <TreeRow key={c.id} node={c} depth={depth + 1} selected={selected} onToggle={onToggle} disabled={disabled} />)}
        </ul>
      )}
    </li>
  );
}

function TargetPicker({ value, onChange, disabled, error }: { value: string[]; onChange: (ids: string[]) => void; disabled: boolean; error?: string }) {
  const { t } = useTranslation();
  const geo = useApi((signal) => request('geoTree', { signal }), [], { cacheKey: 'geoTree' });
  const selected = new Set(value);
  return (
    <fieldset aria-describedby="targets-hint">
      <legend className="flex items-center gap-3 text-lg font-bold text-slate-900"><IconTile name="pin" />{t('composer.targets')}</legend>
      <p id="targets-hint" className="mt-2 text-sm text-slate-600">{t('composer.targetsHint')}</p>
      {geo.loading && <Loading />}
      {geo.error && !geo.data && <ErrorBox message={errorMessage(geo.error, t('common.offlineError'))} onRetry={geo.reload} />}
      {geo.data && (
        <ul className="mt-3 max-h-[32rem] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-1.5">
          {toTree(geo.data).map((n) => (
            <TreeRow key={n.id} node={n} depth={0} selected={selected} disabled={disabled} onToggle={(node) => onChange([...toggleNode(node, selected)])} />
          ))}
        </ul>
      )}
      <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-sm font-semibold text-teal-800 ring-1 ring-inset ring-teal-200"><Icon name="check" className="h-4 w-4" />{t('composer.targetsCount', { n: value.length })}</p>
      <FieldError id="targets-err" message={error} />
    </fieldset>
  );
}

// ── guidance editor ──────────────────────────────────────────────────────────
function RowStatus({ row }: { row: GuidanceRow }) {
  const { t } = useTranslation();
  const { status } = row;
  const look = status === 'aiDraft' ? 'bg-orange-50 text-orange-800 ring-orange-200' : status === 'reviewed' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-slate-100 text-slate-700 ring-slate-200';
  const label = status === 'reviewed' && row.ai && row.reviewedBy
    ? t('composer.ai.reviewedBy', { name: row.reviewedBy })
    : t(`composer.${status === 'new' ? 'new' : status}`);
  return <span className={`inline-flex min-h-[28px] items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${look}`}>{label}</span>;
}

function GuidanceEditor({ rows, onChange, disabled, errors, onReview, reviewing, header }: {
  rows: GuidanceRow[]; onChange: (r: GuidanceRow[]) => void; disabled: boolean; errors?: Record<string, string>;
  /** Saves the row's current text and marks its AI cards reviewed. */
  onReview?: (r: GuidanceRow) => void;
  reviewing?: string | null;
  /** AI controls and summary, shown under the heading. */
  header?: ReactNode;
}) {
  const { t } = useTranslation();
  const set = (key: string, patch: (r: GuidanceRow) => GuidanceRow) => onChange(rows.map((r) => (r.key === key ? patch(r) : r)));
  return (
    <section aria-labelledby="guidance-title" className="space-y-3">
      <div>
        <CardTitle id="guidance-title" icon="book">{t('composer.guidance')}</CardTitle>
        <p className="mt-2 text-sm text-slate-600">{t('composer.guidanceHint')}</p>
      </div>
      {header}
      {rows.map((r, i) => (
        <div
          key={r.key}
          className={`overflow-hidden rounded-xl border ${errors?.[r.key] ? 'border-red-400 ring-1 ring-red-200' : r.status === 'aiDraft' ? 'border-amber-400 ring-1 ring-amber-200' : 'border-slate-200'}`}
        >
          <div className={`flex flex-wrap items-end gap-2 border-b px-3 py-2.5 ${r.status === 'aiDraft' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
            <label className="text-sm font-semibold">
              <span className="block text-xs text-slate-600">{t('composer.phase')} <span className="sr-only">#{i + 1}</span></span>
              <select value={r.phase} disabled={disabled} onChange={(e) => set(r.key, (x) => ({ ...x, phase: e.target.value as GuidanceRow['phase'] }))} className={`${inputCls} mt-0 w-auto`}>
                {PHASE.map((p) => <option key={p} value={p}>{t(`phase.${p}`)}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold">
              <span className="block text-xs text-slate-600">{t('composer.profile')}</span>
              <select value={r.profileKey} disabled={disabled} onChange={(e) => set(r.key, (x) => ({ ...x, profileKey: e.target.value as GuidanceRow['profileKey'] }))} className={`${inputCls} mt-0 w-auto`}>
                {PROFILE_KEY.map((p) => <option key={p} value={p}>{t(`profile.${p}`)}</option>)}
              </select>
            </label>
            <RowStatus row={r} />
            {!disabled && onReview && r.status === 'aiDraft' && (
              <button
                type="button"
                onClick={() => onReview(r)}
                disabled={reviewing !== null && reviewing !== undefined}
                className="inline-flex min-h-touch items-center gap-1.5 rounded-xl border-2 border-teal-700 bg-white px-3 text-sm font-semibold text-teal-800 shadow-sm transition-colors hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:opacity-60"
              >
                <Icon name="check" className="h-4 w-4" />
                {reviewing === r.key ? t('composer.ai.reviewing') : t('composer.ai.markReviewed')}
              </button>
            )}
            {!disabled && (
              <button type="button" onClick={() => onChange(rows.filter((x) => x.key !== r.key))} className="ml-auto inline-flex min-h-touch items-center gap-1 rounded-xl px-3 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600">
                <Icon name="trash" className="h-4 w-4" />
                {t('composer.removeRow')}
              </button>
            )}
          </div>
          <div className={`grid gap-3 p-3 md:grid-cols-2 ${r.status === 'aiDraft' ? 'bg-amber-50/40' : 'bg-white'}`}>
            {(['en', 'or'] as const).map((lang) => (
              <div key={lang} lang={lang} className="space-y-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-teal-800"><Icon name="globe" className="h-3.5 w-3.5" />{t(lang === 'en' ? 'composer.english' : 'composer.odia')}</p>
                <input
                  aria-label={`${t(lang === 'en' ? 'composer.english' : 'composer.odia')} — ${t('composer.rowTitle')}`}
                  placeholder={t('composer.rowTitle')}
                  value={r[lang].title}
                  disabled={disabled}
                  onChange={(e) => set(r.key, (x) => ({ ...x, [lang]: { ...x[lang], title: e.target.value } }))}
                  className={`${inputCls} mt-0 ${lang === 'or' ? 'font-odia' : ''}`}
                />
                <textarea
                  aria-label={`${t(lang === 'en' ? 'composer.english' : 'composer.odia')} — ${t('composer.rowBody')}`}
                  placeholder={t('composer.rowBody')}
                  value={r[lang].body}
                  disabled={disabled}
                  rows={3}
                  onChange={(e) => set(r.key, (x) => ({ ...x, [lang]: { ...x[lang], body: e.target.value } }))}
                  className={`${inputCls} mt-0 py-2 ${lang === 'or' ? 'font-odia' : ''}`}
                />
              </div>
            ))}
          </div>
          {errors?.[r.key] && <p className="px-3 pb-3 text-sm font-semibold text-red-700">{t('composer.errors.required')}</p>}
        </div>
      ))}
      {!disabled && (
        <button type="button" onClick={() => onChange([...rows, emptyRow()])} className={btn.secondary}>
          <Icon name="plus" />
          {t('composer.addRow')}
        </button>
      )}
    </section>
  );
}

// ── AI drafting ──────────────────────────────────────────────────────────────
type AiState = { state: 'idle' | 'busy' | 'off' | 'error' | 'done'; msg?: string };

function AiPanel({ canDraft, needsSave, ai, elapsed, onDraft, summary }: {
  canDraft: boolean; needsSave: boolean; ai: AiState; elapsed: number; onDraft: () => void;
  summary: { total: number; pending: number };
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      {canDraft && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/60 p-3">
          <button type="button" onClick={onDraft} disabled={ai.state === 'busy'} className={btn.accent}>
            <Icon name="book" />
            {ai.state === 'busy' ? t('composer.ai.drafting') : t('composer.ai.draft')}
          </button>
          <p className="min-w-[12rem] flex-1 text-xs text-slate-700">{t('composer.ai.hint')}</p>
        </div>
      )}
      {needsSave && <p className="flex items-start gap-1.5 text-xs text-slate-600"><Icon name="book" className="mt-px h-3.5 w-3.5 shrink-0" />{t('composer.ai.saveFirst')}</p>}
      {ai.state === 'busy' && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">
          <Icon name="sync" className="h-4 w-4 shrink-0 motion-safe:animate-spin" />
          <span className="min-w-0 flex-1">{t('composer.ai.progress', { s: elapsed })}</span>
        </p>
      )}
      {ai.state === 'off' && (
        <div role="note" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <p className="font-semibold">{t('composer.ai.offTitle')}</p>
          <p className="mt-0.5">{t('composer.ai.offBody')}</p>
        </div>
      )}
      {ai.state === 'error' && ai.msg && <ErrorBox message={ai.msg} />}
      {ai.state === 'done' && ai.msg && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{ai.msg}</p>}
      {summary.total > 0 && (
        <p
          role="status"
          className={`rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-inset ${summary.pending > 0 ? 'bg-orange-50 text-orange-800 ring-orange-200' : 'bg-emerald-50 text-emerald-800 ring-emerald-200'}`}
        >
          {summary.pending > 0
            ? t('composer.ai.pending', { pending: summary.pending, total: summary.total })
            : t('composer.ai.allReviewed', { total: summary.total })}
        </p>
      )}
    </div>
  );
}

// ── form field ───────────────────────────────────────────────────────────────
function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-slate-900">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-600">{hint}</p>}
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

// ── history ──────────────────────────────────────────────────────────────────
function History({ currentId, refreshKey }: { currentId?: string; refreshKey: number }) {
  const { t } = useTranslation();
  const lang = useLang();
  const list = useApi((signal) => request('listAlerts', { signal }), [refreshKey]);
  return (
    <Card aria-labelledby="history-title" className="sm:p-6">
      <CardTitle id="history-title" icon="list">{t('composer.history')}</CardTitle>
      {list.loading && <Loading />}
      {list.error && !list.data && <ErrorBox message={errorMessage(list.error, t('common.offlineError'))} onRetry={list.reload} />}
      {list.data && list.data.length === 0 && <p className="mt-3 text-sm text-slate-600">{t('composer.historyEmpty')}</p>}
      <ul className="mt-4 divide-y divide-slate-100">
        {[...(list.data ?? [])].sort((a, b) => b.issuedAt - a.issuedAt).map((a) => (
          <li key={a.id}>
            <Link to={`/control/alerts/${a.id}`} aria-current={a.id === currentId ? 'page' : undefined} className={`grid min-h-touch items-center gap-x-4 gap-y-1 rounded-xl px-3 py-2.5 text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 md:grid-cols-[minmax(0,1fr)_12rem_auto] ${a.id === currentId ? 'bg-teal-50 font-bold ring-1 ring-inset ring-teal-200 hover:bg-teal-50' : ''}`}>
              <span className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700" aria-hidden="true"><Icon name="megaphone" className="h-4 w-4" /></span>
                <span className="min-w-0 break-words">{lang === 'or' ? a.titleOr : a.title}</span>
              </span>
              <span className="flex items-center gap-1.5 pl-12 text-xs font-normal tabular-nums text-slate-600 md:pl-0"><Icon name="clock" className="h-3.5 w-3.5" />{formatDateTime(a.issuedAt, lang)}</span>
              <span className="pl-12 md:pl-0"><StatusChip kind="alert" status={a.status} /></span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ── screen ───────────────────────────────────────────────────────────────────
/** A3 — alert composer: draft → Collector approval → publish; target area tree; bilingual guidance. */
export default function A3AlertComposer() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const { id } = useParams();
  const role = useSession((s) => s.staff?.role ?? null);
  const formId = useId();

  const existing = useApi((signal) => request('getAlert', { params: { id: id! }, signal }), [id], { enabled: !!id });
  const [alert, setAlert] = useState<AlertDTO | null>(null);
  const [form, setForm] = useState<AlertForm>(() => blankForm());
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [historyKey, setHistoryKey] = useState(0);
  /** Which action the current error belongs to, so it shows next to that action. */
  const [errorAt, setErrorAt] = useState<string | null>(null);
  const [ai, setAi] = useState<AiState>({ state: 'idle' });
  const [elapsed, setElapsed] = useState(0);
  const [reviewing, setReviewing] = useState<string | null>(null);

  useEffect(() => {
    if (ai.state !== 'busy') return undefined;
    const start = Date.now();
    setElapsed(0);
    const h = setInterval(() => setElapsed(Math.round((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(h);
  }, [ai.state]);

  // Load (or reset for a new alert) whenever the route changes.
  useEffect(() => {
    if (!id) {
      setAlert(null);
      setForm(blankForm());
    } else if (existing.data && existing.data.id === id) {
      setAlert(existing.data);
      setForm(formFromAlert(existing.data));
    }
    setErrors({});
    setApiError(null);
    setAi({ state: 'idle' });
  }, [id, existing.data]);

  const status = alert?.status ?? null;
  const canDraft = !!role && DRAFTERS.includes(role);
  const editable = canDraft && (status === null || status === 'draft');
  const patch = (p: Partial<AlertForm>) => { setForm((f) => ({ ...f, ...p })); setDone(null); };
  const errText = (e?: string) => (e ? t(`composer.errors.${e}`) : undefined);

  async function run(action: string, fn: () => Promise<AlertDTO>, doneKey: string) {
    setBusy(action);
    setApiError(null);
    setErrorAt(action);
    setDone(null);
    try {
      const a = await fn();
      setAlert(a);
      setForm(formFromAlert(a));
      setDone(t(`composer.done.${doneKey}`));
      setHistoryKey((k) => k + 1);
      if (!id || id !== a.id) navigate(`/control/alerts/${a.id}`, { replace: true });
    } catch (e) {
      setApiError(errorMessage(e, t('error.generic')));
    } finally {
      setBusy(null);
    }
  }

  function save(e: FormEvent) {
    e.preventDefault();
    setErrorAt('save');
    // Saving re-writes guidance as human-written, so unreviewed AI drafts must be reviewed (or removed) first.
    if (approveBlocked(form.rows)) {
      setApiError(t('composer.ai.saveBlocked'));
      return;
    }
    const v = validateForm(form);
    setErrors(v);
    if (hasErrors(v)) {
      setApiError(t('composer.errors.fix'));
      return;
    }
    const body = toRequest(form);
    const check = CreateAlertReq.safeParse(body);
    if (!check.success) {
      setApiError(check.error.issues[0]?.message ?? t('composer.errors.fix'));
      return;
    }
    void run('save', () => (alert ? request('updateAlert', { params: { id: alert.id }, body }) : request('createAlert', { body })), 'saved');
  }

  /** Asks the AI service for guidance drafted from the saved warning text; drafts arrive unreviewed. */
  async function draftWithAi() {
    if (!alert) return;
    setAi({ state: 'busy' });
    setApiError(null);
    setDone(null);
    try {
      const cards = await request('draftGuidance', { params: { id: alert.id } });
      const added = rowsFromGuidance(cards);
      setForm((f) => ({ ...f, rows: [...f.rows.filter((r) => !isBlankRow(r)), ...added] }));
      setAi({ state: 'done', msg: t('composer.ai.done', { n: added.length }) });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CONFLICT' && /not enabled/i.test(e.message)) setAi({ state: 'off' });
      else setAi({ state: 'error', msg: errorMessage(e, t('composer.ai.failed')) });
    }
  }

  /** Saves the row's edited text to its cards and marks them reviewed by the signed-in officer. */
  async function review(r: GuidanceRow) {
    setErrorAt('save');
    const plan = reviewRequests(r);
    if (!plan.ok) {
      setApiError(t('composer.ai.emptyCard', { lang: t(plan.lang === 'en' ? 'composer.english' : 'composer.odia') }));
      return;
    }
    setReviewing(r.key);
    setApiError(null);
    try {
      let by: string | null = null;
      for (const item of plan.items) by = (await request('reviewGuidance', { params: { id: item.id }, body: item.body })).reviewedBy;
      setForm((f) => ({ ...f, rows: f.rows.map((x) => (x.key === r.key ? { ...x, status: 'reviewed', ai: true, reviewedBy: by } : x)) }));
    } catch (e) {
      setApiError(errorMessage(e, t('error.generic')));
    } finally {
      setReviewing(null);
    }
  }

  const summary = aiSummary(form.rows);
  const actionError = apiError && errorAt && ['approve', 'publish', 'cancel'].includes(errorAt) ? apiError : null;
  const formError = apiError && !actionError ? apiError : null;

  if (id && existing.loading) return <Loading />;
  if (id && existing.error && !existing.data) return <ErrorBox message={errorMessage(existing.error, t('error.generic'))} onRetry={existing.reload} />;

  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <PageHeader
          title={alert ? t('composer.titleEdit') : t('composer.titleNew')}
          actions={alert && (
            <Link to="/control/alerts/new" className={btn.secondary}><Icon name="plus" />{t('composer.titleNew')}</Link>
          )}
        />
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <Stepper status={status} />
        </div>
        <p className="flex items-start gap-2 rounded-xl border border-yellow-500/60 bg-yellow px-3 py-2.5 text-sm font-bold text-ink" role="note">
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          {t('composer.simulatedNote')}
        </p>
        {!editable && alert && <p className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-700"><Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />{t('composer.readOnly', { status: t(`status.alert.${alert.status}`) })}</p>}
        {done && <p role="status" className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200"><Icon name="check" className="mt-0.5 h-4 w-4 shrink-0" />{done}</p>}
        {formError && <ErrorBox message={formError} />}
      </header>

      <form id={formId} onSubmit={save} noValidate className="space-y-6">
        <div className="grid items-stretch gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <Card aria-labelledby="config-title" className="min-w-0 sm:p-6">
            <CardTitle id="config-title" icon="megaphone">{t('composer.configuration')}</CardTitle>
            <p className="mt-1 text-sm text-slate-600">{t('composer.details')}</p>
            <div className="mt-5 grid gap-x-5 gap-y-4 md:grid-cols-2">
            <Field id="a-source" label={t('composer.source')} hint={t('composer.sourceHint')} error={errText(errors.source)}>
              <input id="a-source" value={form.source} disabled={!editable} onChange={(e) => patch({ source: e.target.value })} className={inputCls} aria-invalid={!!errors.source} />
            </Field>
            <Field id="a-sev" label={t('composer.severity')}>
              <select id="a-sev" value={form.severity} disabled={!editable} onChange={(e) => patch({ severity: e.target.value as AlertForm['severity'] })} className={inputCls}>
                {ALERT_SEVERITY.map((s) => <option key={s} value={s}>{t(`severity.${s}`)}</option>)}
              </select>
            </Field>
            <Field id="a-title" label={t('composer.titleEn')} error={errText(errors.title)}>
              <input id="a-title" lang="en" value={form.title} disabled={!editable} onChange={(e) => patch({ title: e.target.value })} className={inputCls} aria-invalid={!!errors.title} />
            </Field>
            <Field id="a-title-or" label={t('composer.titleOr')} error={errText(errors.titleOr)}>
              <input id="a-title-or" lang="or" value={form.titleOr} disabled={!editable} onChange={(e) => patch({ titleOr: e.target.value })} className={`${inputCls} font-odia`} aria-invalid={!!errors.titleOr} />
            </Field>
            <div className="md:col-span-2">
            <Field id="a-text" label={t('composer.originalText')} error={errText(errors.originalText)}>
              <textarea id="a-text" rows={4} value={form.originalText} disabled={!editable} onChange={(e) => patch({ originalText: e.target.value })} className={`${inputCls} py-2`} aria-invalid={!!errors.originalText} />
            </Field>
            </div>
              <Field id="a-issued" label={t('composer.issuedAt')} error={errText(errors.issuedAt)}>
                <input id="a-issued" type="datetime-local" value={form.issuedAt} disabled={!editable} onChange={(e) => patch({ issuedAt: e.target.value })} className={inputCls} />
              </Field>
              <Field id="a-expires" label={t('composer.expiresAt')} error={errText(errors.expiresAt)}>
                <input id="a-expires" type="datetime-local" value={form.expiresAt} disabled={!editable} onChange={(e) => patch({ expiresAt: e.target.value })} className={inputCls} aria-invalid={!!errors.expiresAt} />
              </Field>
            </div>
          </Card>
          <Card className="min-w-0 sm:p-6">
            <TargetPicker value={form.targets} onChange={(targets) => patch({ targets })} disabled={!editable} error={errText(errors.targets)} />
          </Card>
        </div>

          <Card className="sm:p-6">
            <GuidanceEditor
              rows={form.rows}
              onChange={(rows) => patch({ rows })}
              disabled={!editable}
              errors={errors.rows}
              onReview={(r) => void review(r)}
              reviewing={reviewing}
              header={(
                <AiPanel
                  canDraft={!!alert && status === 'draft' && role === 'deoc_officer'}
                  needsSave={!alert && role === 'deoc_officer'}
                  ai={ai}
                  elapsed={elapsed}
                  onDraft={() => void draftWithAi()}
                  summary={summary}
                />
              )}
            />
          </Card>

          <Card aria-labelledby="actions-title" className="space-y-3 border-teal-200 ring-1 ring-teal-100 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle id="actions-title" icon="check">{t('composer.actions')}</CardTitle>
              <div className="flex flex-wrap gap-3">
              {editable && (
                <button type="submit" form={formId} disabled={busy !== null} className={btn.primary}>
                  <Icon name="check" />
                  {busy === 'save' ? t('composer.saving') : t('composer.saveDraft')}
                </button>
              )}
              {alert && status === 'draft' && role === 'collector' && (
                <button type="button" disabled={busy !== null} onClick={() => run('approve', () => request('approveAlert', { params: { id: alert.id } }), 'approved')} className={btn.primary}>
                  <Icon name="check" />
                  {t('composer.approve')}
                </button>
              )}
              {alert && status === 'approved' && canDraft && (
                <button type="button" disabled={busy !== null} onClick={() => run('publish', () => request('publishAlert', { params: { id: alert.id } }), 'published')} className={btn.primary}>
                  <Icon name="megaphone" />
                  {t('composer.publish')}
                </button>
              )}
              {alert && role === 'collector' && status !== 'cancelled' && status !== 'superseded' && (
                <button type="button" disabled={busy !== null} onClick={() => setCancelOpen(true)} className={btn.secondary}>
                  <Icon name="x" />
                  {t('composer.cancelAlert')}
                </button>
              )}
              </div>
            </div>
            {actionError && <ErrorBox message={actionError} />}
            {alert && status === 'draft' && approveBlocked(form.rows) && (
              <p className="flex items-start gap-2 rounded-xl bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-800 ring-1 ring-inset ring-orange-200"><Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />{t('composer.ai.approveBlocked')}</p>
            )}
            {alert && status === 'draft' && role !== 'collector' && <p className="flex items-start gap-2 text-sm text-slate-600"><Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />{t('composer.onlyCollector')}</p>}
            {alert && status === 'draft' && <p className="text-sm text-slate-600">{t('composer.needsApproval')}</p>}

            {cancelOpen && alert && (
              <div className="space-y-2 rounded-xl border border-red-300 bg-red-50 p-3" role="dialog" aria-labelledby="cancel-title">
                <label id="cancel-title" htmlFor="cancel-reason" className="block font-semibold text-red-800">{t('composer.cancelReason')}</label>
                <textarea id="cancel-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className={`${inputCls} py-2`} />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy !== null || reason.trim().length < 3}
                    onClick={() => run('cancel', () => request('cancelAlert', { params: { id: alert.id }, body: { reason: reason.trim() } }), 'cancelled').then(() => setCancelOpen(false))}
                    className={btn.danger}
                  >
                    {t('composer.confirmCancel')}
                  </button>
                  <button type="button" onClick={() => setCancelOpen(false)} className={btn.secondary}>{t('composer.keep')}</button>
                </div>
              </div>
            )}
            {alert?.approvedBy && alert.approvedAt !== null && (
              <p className="border-t border-slate-100 pt-3 text-xs text-slate-600">
                {t('status.alert.approved')}: {alert.approvedBy} · {formatDateTime(alert.approvedAt, lang)}
                {alert.publishedAt !== null && ` · ${t('status.alert.published')}: ${formatDateTime(alert.publishedAt, lang)}`}
              </p>
            )}
          </Card>
      </form>

      <History currentId={alert?.id} refreshKey={historyKey} />
    </div>
  );
}
