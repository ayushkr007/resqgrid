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
import { btn, Card, ErrorBox, FieldError, inputCls, Loading } from '../../components/ui';
import {
  aiSummary, approveBlocked, blankForm, emptyRow, formFromAlert, hasErrors, isBlankRow, reviewRequests,
  rowsFromGuidance, toRequest, validateForm,
  type AlertForm, type FormErrors, type GuidanceRow,
} from '../../lib/composer';
import { formatDateTime } from '../../lib/format';
import { checkState, toggleNode, toTree, type TreeNode } from '../../lib/targetTree';
import { pickName, useLang } from '../../lib/useLang';
import { useSession } from '../../state/session';

const DRAFTERS: readonly Role[] = ['deoc_officer', 'collector'];

// ── stepper ──────────────────────────────────────────────────────────────────
function Stepper({ status }: { status: AlertStatus | null }) {
  const { t } = useTranslation();
  const steps = ['draft', 'approved', 'published'] as const;
  const reached = status === 'published' || status === 'superseded' ? 2 : status === 'approved' ? 1 : status === 'draft' ? 0 : -1;
  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label="Status">
      {steps.map((s, i) => {
        const done = i <= reached;
        return (
          <li key={s} className="flex items-center gap-2">
            <span
              aria-current={i === reached ? 'step' : undefined}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${done ? 'bg-navy text-white' : 'bg-white text-muted ring-1 ring-line'}`}
            >
              {done && <Icon name="check" className="h-4 w-4" />}
              {t(`status.alert.${s}`)}
            </span>
            {i < steps.length - 1 && <Icon name="chevronRight" className="h-4 w-4 text-muted" />}
          </li>
        );
      })}
      {status === 'cancelled' && <StatusChip kind="alert" status="cancelled" />}
    </ol>
  );
}

// ── target tree ──────────────────────────────────────────────────────────────
function TreeRow({ node, depth, selected, onToggle, disabled }: {
  node: TreeNode; depth: number; selected: ReadonlySet<string>; onToggle: (n: TreeNode) => void; disabled: boolean;
}) {
  const lang = useLang();
  const ref = useRef<HTMLInputElement>(null);
  const state = checkState(node, selected);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'some';
  }, [state]);
  return (
    <li>
      <label className="flex min-h-touch cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-bg" style={{ paddingLeft: `${8 + depth * 20}px` }}>
        <input
          ref={ref}
          type="checkbox"
          checked={state === 'all'}
          aria-checked={state === 'some' ? 'mixed' : state === 'all'}
          onChange={() => onToggle(node)}
          disabled={disabled}
          className="h-5 w-5 accent-[#0B1530]"
        />
        <span className={node.children.length ? 'font-semibold' : ''}>{pickName(lang, node)}</span>
      </label>
      {node.children.length > 0 && (
        <ul>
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
      <legend className="text-lg font-bold">{t('composer.targets')}</legend>
      <p id="targets-hint" className="text-sm text-muted">{t('composer.targetsHint')}</p>
      {geo.loading && <Loading />}
      {geo.error && !geo.data && <ErrorBox message={errorMessage(geo.error, t('common.offlineError'))} onRetry={geo.reload} />}
      {geo.data && (
        <ul className="mt-2 rounded-xl border border-line bg-white py-1">
          {toTree(geo.data).map((n) => (
            <TreeRow key={n.id} node={n} depth={0} selected={selected} disabled={disabled} onToggle={(node) => onChange([...toggleNode(node, selected)])} />
          ))}
        </ul>
      )}
      <p className="mt-1 text-sm font-semibold">{t('composer.targetsCount', { n: value.length })}</p>
      <FieldError id="targets-err" message={error} />
    </fieldset>
  );
}

// ── guidance editor ──────────────────────────────────────────────────────────
function RowStatus({ row }: { row: GuidanceRow }) {
  const { t } = useTranslation();
  const { status } = row;
  const look = status === 'aiDraft' ? 'bg-[#FDEBD3] text-[#8A3B05]' : status === 'reviewed' ? 'bg-[#DDF3E4] text-[#14652F]' : 'bg-[#E3E8F2] text-[#23304F]';
  const label = status === 'reviewed' && row.ai && row.reviewedBy
    ? t('composer.ai.reviewedBy', { name: row.reviewedBy })
    : t(`composer.${status === 'new' ? 'new' : status}`);
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${look}`}>{label}</span>;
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
        <h2 id="guidance-title" className="text-lg font-bold">{t('composer.guidance')}</h2>
        <p className="text-sm text-muted">{t('composer.guidanceHint')}</p>
      </div>
      {header}
      {rows.map((r, i) => (
        <div
          key={r.key}
          className={`rounded-xl border bg-white p-3 ${errors?.[r.key] ? 'border-red' : r.status === 'aiDraft' ? 'border-2 border-amber bg-[#FFF9EF]' : 'border-line'}`}
        >
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm font-semibold">
              <span className="block text-xs text-muted">{t('composer.phase')} <span className="sr-only">#{i + 1}</span></span>
              <select value={r.phase} disabled={disabled} onChange={(e) => set(r.key, (x) => ({ ...x, phase: e.target.value as GuidanceRow['phase'] }))} className={`${inputCls} mt-0 w-auto`}>
                {PHASE.map((p) => <option key={p} value={p}>{t(`phase.${p}`)}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold">
              <span className="block text-xs text-muted">{t('composer.profile')}</span>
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
                className="inline-flex min-h-touch items-center gap-1.5 rounded-lg border-2 border-navy bg-white px-3 text-sm font-semibold text-navy disabled:opacity-60"
              >
                <Icon name="check" className="h-4 w-4" />
                {reviewing === r.key ? t('composer.ai.reviewing') : t('composer.ai.markReviewed')}
              </button>
            )}
            {!disabled && (
              <button type="button" onClick={() => onChange(rows.filter((x) => x.key !== r.key))} className="ml-auto inline-flex min-h-touch items-center gap-1 rounded-lg px-2 text-sm font-semibold text-[#9B1C1C]">
                <Icon name="trash" className="h-4 w-4" />
                {t('composer.removeRow')}
              </button>
            )}
          </div>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            {(['en', 'or'] as const).map((lang) => (
              <div key={lang} lang={lang} className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">{t(lang === 'en' ? 'composer.english' : 'composer.odia')}</p>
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
          {errors?.[r.key] && <p className="mt-1 text-sm font-semibold text-[#9B1C1C]">{t('composer.errors.required')}</p>}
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
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onDraft} disabled={ai.state === 'busy'} className={btn.secondary}>
            <Icon name="book" />
            {ai.state === 'busy' ? t('composer.ai.drafting') : t('composer.ai.draft')}
          </button>
          <p className="min-w-0 flex-1 text-xs text-muted">{t('composer.ai.hint')}</p>
        </div>
      )}
      {needsSave && <p className="text-xs text-muted">{t('composer.ai.saveFirst')}</p>}
      {ai.state === 'busy' && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-[#E3E8F2] px-3 py-2 text-sm font-semibold text-[#23304F]">
          <Icon name="sync" className="h-4 w-4 shrink-0 animate-spin" />
          <span className="min-w-0 flex-1">{t('composer.ai.progress', { s: elapsed })}</span>
        </p>
      )}
      {ai.state === 'off' && (
        <div role="note" className="rounded-xl border border-line bg-[#E3E8F2] px-3 py-2 text-sm text-[#23304F]">
          <p className="font-semibold">{t('composer.ai.offTitle')}</p>
          <p className="mt-0.5">{t('composer.ai.offBody')}</p>
        </div>
      )}
      {ai.state === 'error' && ai.msg && <ErrorBox message={ai.msg} />}
      {ai.state === 'done' && ai.msg && <p role="status" className="rounded-xl bg-[#DDF3E4] px-3 py-2 text-sm font-semibold text-[#14652F]">{ai.msg}</p>}
      {summary.total > 0 && (
        <p
          role="status"
          className={`rounded-xl px-3 py-2 text-sm font-semibold ${summary.pending > 0 ? 'bg-[#FDEBD3] text-[#8A3B05]' : 'bg-[#DDF3E4] text-[#14652F]'}`}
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
      <label htmlFor={id} className="block text-sm font-semibold">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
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
    <Card aria-labelledby="history-title">
      <h2 id="history-title" className="text-lg font-bold">{t('composer.history')}</h2>
      {list.loading && <Loading />}
      {list.error && !list.data && <ErrorBox message={errorMessage(list.error, t('common.offlineError'))} onRetry={list.reload} />}
      {list.data && list.data.length === 0 && <p className="mt-2 text-sm text-muted">{t('composer.historyEmpty')}</p>}
      <ul className="mt-2 divide-y divide-line">
        {[...(list.data ?? [])].sort((a, b) => b.issuedAt - a.issuedAt).map((a) => (
          <li key={a.id}>
            <Link to={`/control/alerts/${a.id}`} aria-current={a.id === currentId ? 'page' : undefined} className={`flex min-h-touch flex-wrap items-center gap-2 py-2 ${a.id === currentId ? 'font-bold' : ''}`}>
              <span className="min-w-0 flex-1">
                <span className="block break-words">{lang === 'or' ? a.titleOr : a.title}</span>
                <span className="block text-xs text-muted">{formatDateTime(a.issuedAt, lang)}</span>
              </span>
              <StatusChip kind="alert" status={a.status} />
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
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">{alert ? t('composer.titleEdit') : t('composer.titleNew')}</h1>
          {alert && (
            <Link to="/control/alerts/new" className={btn.secondary}><Icon name="plus" />{t('composer.titleNew')}</Link>
          )}
        </div>
        <Stepper status={status} />
        <p className="flex items-start gap-2 rounded-xl bg-yellow px-3 py-2 text-sm font-bold text-navy" role="note">
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          {t('composer.simulatedNote')}
        </p>
        {!editable && alert && <p className="rounded-xl bg-[#E3E8F2] px-3 py-2 text-sm font-semibold text-[#23304F]">{t('composer.readOnly', { status: t(`status.alert.${alert.status}`) })}</p>}
        {done && <p role="status" className="rounded-xl bg-[#DDF3E4] px-3 py-2 text-sm font-semibold text-[#14652F]">{done}</p>}
        {formError && <ErrorBox message={formError} />}
      </header>

      <form id={formId} onSubmit={save} noValidate className="grid gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="space-y-5">
          <Card className="space-y-4">
            <h2 className="text-lg font-bold">{t('composer.details')}</h2>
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
            <Field id="a-text" label={t('composer.originalText')} error={errText(errors.originalText)}>
              <textarea id="a-text" rows={4} value={form.originalText} disabled={!editable} onChange={(e) => patch({ originalText: e.target.value })} className={`${inputCls} py-2`} aria-invalid={!!errors.originalText} />
            </Field>
            <div className="grid gap-4 2xl:grid-cols-2">
              <Field id="a-issued" label={t('composer.issuedAt')} error={errText(errors.issuedAt)}>
                <input id="a-issued" type="datetime-local" value={form.issuedAt} disabled={!editable} onChange={(e) => patch({ issuedAt: e.target.value })} className={inputCls} />
              </Field>
              <Field id="a-expires" label={t('composer.expiresAt')} error={errText(errors.expiresAt)}>
                <input id="a-expires" type="datetime-local" value={form.expiresAt} disabled={!editable} onChange={(e) => patch({ expiresAt: e.target.value })} className={inputCls} aria-invalid={!!errors.expiresAt} />
              </Field>
            </div>
          </Card>
          <Card>
            <TargetPicker value={form.targets} onChange={(targets) => patch({ targets })} disabled={!editable} error={errText(errors.targets)} />
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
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

          <Card className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {editable && (
                <button type="submit" form={formId} disabled={busy !== null} className={btn.primary}>
                  <Icon name="check" />
                  {busy === 'save' ? t('composer.saving') : t('composer.saveDraft')}
                </button>
              )}
              {alert && status === 'draft' && role === 'collector' && (
                <button type="button" disabled={busy !== null} onClick={() => run('approve', () => request('approveAlert', { params: { id: alert.id } }), 'approved')} className={btn.accent}>
                  <Icon name="check" />
                  {t('composer.approve')}
                </button>
              )}
              {alert && status === 'approved' && canDraft && (
                <button type="button" disabled={busy !== null} onClick={() => run('publish', () => request('publishAlert', { params: { id: alert.id } }), 'published')} className={btn.danger}>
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
            {actionError && <ErrorBox message={actionError} />}
            {alert && status === 'draft' && approveBlocked(form.rows) && (
              <p className="rounded-lg bg-[#FDEBD3] px-3 py-2 text-sm font-semibold text-[#8A3B05]">{t('composer.ai.approveBlocked')}</p>
            )}
            {alert && status === 'draft' && role !== 'collector' && <p className="text-sm text-muted">{t('composer.onlyCollector')}</p>}
            {alert && status === 'draft' && <p className="text-sm text-muted">{t('composer.needsApproval')}</p>}

            {cancelOpen && alert && (
              <div className="space-y-2 rounded-xl border-2 border-red p-3" role="dialog" aria-labelledby="cancel-title">
                <label id="cancel-title" htmlFor="cancel-reason" className="block font-semibold">{t('composer.cancelReason')}</label>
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
              <p className="text-xs text-muted">
                {t('status.alert.approved')}: {alert.approvedBy} · {formatDateTime(alert.approvedAt, lang)}
                {alert.publishedAt !== null && ` · ${t('status.alert.published')}: ${formatDateTime(alert.publishedAt, lang)}`}
              </p>
            )}
          </Card>
        </div>
      </form>

      <History currentId={alert?.id} refreshKey={historyKey} />
    </div>
  );
}
