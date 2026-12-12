import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { SOS_PRIORITY, SOS_TYPE, type EscalateTo, type SosDTO, type SosPriority, type SosType } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { MapView } from '../../components/MapView';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, FieldError, IconTile, inputCls, Loading, PageHeader } from '../../components/ui';
import { formatDateTime } from '../../lib/format';
import { useLang } from '../../lib/useLang';
import { newUuid, useSession } from '../../state/session';
import { activityLabelKey } from './activityLabels';
import { CardTitle, PriorityBadge, SOS_TYPE_ICON, SosTypeLabel, SourceBadge, VulnChips } from './sosBits';
import {
  canTriage, distanceLabel, emptyPhoneRequest, isPriority, legalActions, normalisePhone,
  validatePhoneRequest, waiting, type PhoneRequestForm,
} from './triage';

type Msg = { kind: 'ok' | 'err'; text: string } | null;

function BackLink() {
  const { t } = useTranslation();
  return (
    <Link to="/control" className={btn.link}>
      <Icon name="chevronLeft" className="h-4 w-4" />{t('triage.back')}
    </Link>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] items-center gap-3 py-2 text-sm">
      <dt className="font-semibold text-slate-600">{label}</dt>
      <dd className="min-w-0 break-words text-slate-900">{children}</dd>
    </div>
  );
}

function RoutedBanner({ to }: { to: EscalateTo }) {
  const { t } = useTranslation();
  return (
    <p role="status" className="flex items-start gap-2 rounded-xl border border-red-300 border-l-4 border-l-red-600 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700 shadow-sm">
      <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
      {t(to === 'seoc' ? 'triage.actions.routedSeoc' : 'triage.actions.routedCollector')}
    </p>
  );
}

/** A4 — triage one SOS: details, legal actions for this status and role, history. */
export default function A4SosTriage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { id = '' } = useParams();
  const staff = useSession((s) => s.staff);
  const role = staff?.role ?? null;

  const sos = useApi((signal) => request('getSos', { params: { id }, signal }), [id], { pollMs: 5000 });
  const s = sos.data;
  const actions = s ? legalActions(s.status, role) : [];
  const needsVolunteers = actions.includes('assign') || actions.includes('verifyAssign');

  const history = useApi((signal) => request('audit', { query: { entityType: 'sos', entityId: id }, signal }), [id, s?.status], { pollMs: 10000 });
  const vols = useApi(
    (signal) => request('listVolunteers', { query: { villageId: s?.villageId }, signal }),
    [s?.villageId, needsVolunteers],
    { enabled: !!s && needsVolunteers },
  );
  const openSos = useApi(
    (signal) => request('listSos', { query: { jurisdictionId: staff?.jurisdiction.id ?? '' }, signal }),
    [staff?.jurisdiction.id, actions.includes('duplicate')],
    { enabled: !!staff && actions.includes('duplicate') },
  );
  // Village coordinates for requests sent without GPS.
  const villages = useApi((signal) => request('listVillages', { query: {}, signal }), [], { cacheKey: 'villages:all' });

  const [volunteerId, setVolunteerId] = useState('');
  const [priority, setPriority] = useState<SosPriority | ''>('');
  const [dupOf, setDupOf] = useState('');
  const [escTo, setEscTo] = useState<EscalateTo>('seoc');
  const [reason, setReason] = useState('');
  const [reasonErr, setReasonErr] = useState<string | undefined>();
  const [showEscalate, setShowEscalate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [routed, setRouted] = useState<EscalateTo | null>(null);

  const now = Date.now();
  const village = villages.data?.find((v) => v.id === s?.villageId);
  const point = s && s.lat !== null && s.lng !== null ? { lat: s.lat, lng: s.lng } : village ? { lat: village.lat, lng: village.lng } : null;
  const mapSos = useMemo(
    () => (s && point ? [{ id: s.id, lat: point.lat, lng: point.lng, label: t(`triage.typeLabel.${s.type}`), priority: s.priority, status: s.status }] : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s?.id, s?.priority, s?.status, point?.lat, point?.lng, lang],
  );
  const duplicateCandidates = (openSos.data ?? []).filter(
    (o) => s && o.id !== s.id && o.villageId === s.villageId && o.status !== 'duplicate' && o.status !== 'resolved',
  );

  async function run(fn: () => Promise<string>) {
    setBusy(true);
    setMsg(null);
    try {
      const text = await fn();
      setMsg({ kind: 'ok', text });
      sos.reload();
      history.reload();
    } catch (e) {
      setMsg({ kind: 'err', text: errorMessage(e, t('common.offlineError')) });
      sos.reload();
    } finally {
      setBusy(false);
    }
  }

  const chosenPriority = (cur: SosDTO): SosPriority => (priority && isPriority(priority) ? priority : cur.priority);
  const volunteerName = () => vols.data?.find((v) => v.id === volunteerId)?.name ?? '';

  const doAssign = (verifyFirst: boolean) => {
    if (!s) return;
    if (!volunteerId) { setMsg({ kind: 'err', text: t('triage.actions.pickVolunteer') }); return; }
    void run(async () => {
      if (verifyFirst) await request('verifySos', { params: { id: s.id } });
      await request('assignSos', { params: { id: s.id }, body: { volunteerUserId: volunteerId, priority: chosenPriority(s) } });
      return t('triage.actions.assignDone', { name: volunteerName() });
    });
  };

  const doEscalate = (e: FormEvent) => {
    e.preventDefault();
    if (!s) return;
    if (reason.trim().length < 3) { setReasonErr(t('triage.actions.reasonInvalid')); return; }
    setReasonErr(undefined);
    const to = escTo;
    void run(async () => {
      await request('escalateSos', { params: { id: s.id }, body: { reason: reason.trim(), to } });
      setRouted(to);
      setShowEscalate(false);
      setReason('');
      return t(to === 'seoc' ? 'triage.actions.routedSeoc' : 'triage.actions.routedCollector');
    });
  };

  if (sos.loading) return <Loading />;
  if (!s) {
    return (
      <div className="space-y-3">
        <BackLink />
        <ErrorBox message={sos.error && 'code' in sos.error && sos.error.code === 'NOT_FOUND' ? t('triage.notFound') : errorMessage(sos.error, t('common.offlineError'))} onRetry={sos.reload} />
      </div>
    );
  }

  const taskEvents = (history.data ?? []).filter((h) => h.action.startsWith('task.'));
  const lastTask = taskEvents.sort((a, b) => b.createdAt - a.createdAt)[0];
  const escalatedTo = routed ?? (s.status === 'escalated' ? s.escalatedTo : null);

  return (
    <div className="space-y-5">
      <BackLink />
      <header className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border bg-white p-4 shadow-sm sm:p-5 ${s.priority === 'critical' ? 'border-red-300 border-l-4 border-l-red-600' : 'border-slate-200'}`}>
        <IconTile name="sos" tone="red" />
        <h1 className="min-w-0 flex-1 text-2xl font-bold tracking-tight text-slate-900">{t('triage.title')}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip kind="sos" status={s.status} />
          <PriorityBadge priority={s.priority} />
          <SourceBadge source={s.source} />
        </div>
      </header>
      {escalatedTo && <RoutedBanner to={escalatedTo} />}

      <div className="grid gap-4 xl:grid-cols-3">
        {/* Left: details */}
        <Card aria-labelledby="details-title" className="min-w-0">
          <CardTitle id="details-title" icon="list">{t('triage.details')}</CardTitle>
          <dl className="mt-3 divide-y divide-slate-100">
            <Row label={t('triage.type')}><SosTypeLabel type={s.type} /></Row>
            <Row label={t('triage.people')}>{t('triage.peopleValue', { n: s.peopleCount })}</Row>
            <Row label={t('triage.vulnerable')}><VulnChips v={s.vulnerability} empty={t('triage.none')} /></Row>
            <Row label={t('triage.source')}><SourceBadge source={s.source} /></Row>
            <Row label={t('triage.callback')}>
              {s.callbackPhone ? (
                <a href={`tel:${s.callbackPhone.replace(/[^\d+]/g, '')}`} className="inline-flex min-h-touch items-center gap-1.5 font-semibold text-teal-700 underline underline-offset-2 hover:text-teal-800">
                  <Icon name="phone" className="h-4 w-4" />{s.callbackPhone}
                </a>
              ) : (
                <span className="text-slate-600">{t('triage.noNumber')}</span>
              )}
            </Row>
            <Row label={t('triage.received')}>{formatDateTime(s.receivedAt, lang)}</Row>
            <Row label={t('triage.waiting')}>{s.status === 'resolved' || s.status === 'duplicate' ? '—' : waiting(s.receivedAt, now, lang)}</Row>
            <Row label={t('triage.phone.village')}>{s.villageName}</Row>
            {s.note && <Row label={t('triage.note')}>{s.note}</Row>}
          </dl>
          <h3 className="mt-4 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-teal-700"><Icon name="pin" className="h-4 w-4" />{t('triage.location')}</h3>
          {s.lat === null && <p className="mt-1 text-xs text-slate-600">{t('triage.noGps')}</p>}
          <div className="mt-2">
            <MapView sos={mapSos} focus={point ? { ...point, zoom: 14 } : undefined} heightClass="h-[220px]" showLegend={false} />
          </div>
        </Card>

        {/* Middle: actions */}
        <Card aria-labelledby="actions-title" className={`min-w-0 ${canTriage(role) && actions.length > 0 ? 'border-teal-200 ring-1 ring-teal-100' : ''}`}>
          <CardTitle id="actions-title" icon="tasks">{t('triage.actions.title')}</CardTitle>
          {!canTriage(role) ? (
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-700"><Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />{t('triage.actions.readOnly')}</p>
          ) : actions.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">{t('triage.actions.none')}</p>
          ) : (
            <div className="mt-4 space-y-5">
              {actions.includes('verify') && (
                <button type="button" disabled={busy} className={`${btn.secondary} w-full`}
                  onClick={() => void run(async () => { await request('verifySos', { params: { id: s.id } }); return t('triage.actions.verifyDone'); })}>
                  <Icon name="check" />{t('triage.actions.verify')}
                </button>
              )}

              {(actions.includes('assign') || actions.includes('verifyAssign')) && (
                <fieldset className="space-y-2.5">
                  <legend className="mb-1 text-xs font-bold uppercase tracking-[0.12em] text-teal-700">{t('triage.actions.assignTitle')}</legend>
                  {vols.loading && <Loading />}
                  {vols.error && <ErrorBox message={errorMessage(vols.error, t('common.offlineError'))} onRetry={vols.reload} />}
                  {vols.data?.length === 0 && <p className="text-sm text-slate-600">{t('triage.actions.volunteersEmpty')}</p>}
                  <ul className="space-y-2">
                    {vols.data?.map((v) => (
                      <li key={v.id}>
                        <label className={`flex min-h-touch cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 transition-colors focus-within:ring-2 focus-within:ring-teal-600 ${volunteerId === v.id ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}`}>
                          <input type="radio" name="volunteer" value={v.id} checked={volunteerId === v.id} onChange={() => setVolunteerId(v.id)} className="h-5 w-5 accent-teal-700" />
                          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700" aria-hidden="true"><Icon name="user" className="h-4 w-4" /></span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold text-slate-900">{v.name}</span>
                            <span className="block text-xs text-slate-600">
                              {v.villageName}{v.distanceM !== null ? ` · ${distanceLabel(v.distanceM)}` : ''} · {t('triage.actions.openTasks', { n: v.openTasks })}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <label className="block pt-1 text-sm font-semibold text-slate-900" htmlFor="priority">{t('triage.priorityLabel')}</label>
                  <select id="priority" className={inputCls} value={priority || s.priority} onChange={(e) => setPriority(e.target.value as SosPriority)}>
                    {SOS_PRIORITY.map((p) => <option key={p} value={p}>{t(`triage.priority.${p}`)}</option>)}
                  </select>
                  <button type="button" disabled={busy} className={`${btn.primary} w-full`} onClick={() => doAssign(actions.includes('verifyAssign') && !actions.includes('assign'))}>
                    <Icon name="user" />{actions.includes('assign') ? t('triage.actions.assign') : t('triage.actions.verifyAssign')}
                  </button>
                </fieldset>
              )}

              {actions.includes('duplicate') && (
                <fieldset className="space-y-2 border-t border-slate-100 pt-4">
                  <legend className="sr-only">{t('triage.actions.duplicate')}</legend>
                  <label htmlFor="dup" className="block text-xs font-bold uppercase tracking-[0.12em] text-teal-700">{t('triage.actions.duplicatePick')}</label>
                  {duplicateCandidates.length === 0 ? (
                    <p className="text-sm text-slate-600">{t('triage.actions.duplicateNone')}</p>
                  ) : (
                    <>
                      <select id="dup" className={inputCls} value={dupOf} onChange={(e) => setDupOf(e.target.value)}>
                        <option value="">{t('triage.actions.duplicateChoose')}</option>
                        {duplicateCandidates.map((o) => (
                          <option key={o.id} value={o.id}>
                            {t(`triage.typeLabel.${o.type}`)} · {t('triage.peopleValue', { n: o.peopleCount })} · {formatDateTime(o.receivedAt, lang)}
                          </option>
                        ))}
                      </select>
                      <button type="button" disabled={busy || !dupOf} className={`${btn.secondary} w-full`}
                        onClick={() => void run(async () => { await request('duplicateSos', { params: { id: s.id }, body: { duplicateOf: dupOf } }); return t('triage.actions.duplicateDone'); })}>
                        {t('triage.actions.duplicate')}
                      </button>
                    </>
                  )}
                </fieldset>
              )}

              {actions.includes('escalate') && (
                <div className="border-t border-slate-100 pt-4">
                  {!showEscalate ? (
                    <button type="button" disabled={busy} className={`${btn.secondary} w-full hover:border-red-400 hover:text-red-700`} onClick={() => setShowEscalate(true)}>
                      <Icon name="alert" />{t('triage.actions.escalate')}
                    </button>
                  ) : (
                    <form onSubmit={doEscalate} className="space-y-2.5 rounded-xl border border-red-200 bg-red-50/50 p-3" noValidate>
                      <h3 className="text-sm font-bold text-red-800">{t('triage.actions.escalateTitle')}</h3>
                      <fieldset className="flex flex-wrap gap-2">
                        <legend className="mb-1 text-sm font-semibold text-slate-900">{t('triage.actions.escalateTo')}</legend>
                        {(['seoc', 'collector'] as const).map((to) => (
                          <label key={to} className={`flex min-h-touch cursor-pointer items-center gap-2 rounded-xl border bg-white px-3 font-semibold text-slate-900 transition-colors focus-within:ring-2 focus-within:ring-teal-600 ${escTo === to ? 'border-teal-600 ring-1 ring-teal-600' : 'border-slate-300 hover:border-slate-400'}`}>
                            <input type="radio" name="escto" checked={escTo === to} onChange={() => setEscTo(to)} className="h-5 w-5 accent-teal-700" />
                            {t(to === 'seoc' ? 'triage.actions.toSeoc' : 'triage.actions.toCollector')}
                          </label>
                        ))}
                      </fieldset>
                      <label htmlFor="reason" className="block text-sm font-semibold text-slate-900">{t('triage.actions.reason')}</label>
                      <textarea id="reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} aria-describedby="reason-err reason-hint"
                        className={`${inputCls} py-2`} />
                      <p id="reason-hint" className="text-xs text-slate-600">{t('triage.actions.reasonHint')}</p>
                      <FieldError id="reason-err" message={reasonErr} />
                      <div className="flex flex-wrap gap-2">
                        <button type="submit" disabled={busy} className={btn.danger}>{t('triage.actions.escalateConfirm')}</button>
                        <button type="button" className={btn.secondary} onClick={() => setShowEscalate(false)}>{t('common.cancel')}</button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
          {busy && <p className="mt-4 text-sm text-slate-600" role="status">{t('triage.actions.working')}</p>}
          {msg && (
            <p role={msg.kind === 'err' ? 'alert' : 'status'}
              className={`mt-4 rounded-xl px-3 py-2.5 text-sm font-semibold ring-1 ring-inset ${msg.kind === 'ok' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-red-50 text-red-700 ring-red-200'}`}>
              {msg.text}
            </p>
          )}
        </Card>

        {/* Right: history */}
        <Card aria-labelledby="history-title" className="min-w-0">
          <CardTitle id="history-title" icon="clock">{t('triage.history.title')}</CardTitle>
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-teal-700">{t('triage.history.task')}</p>
            {s.assignedTo ? (
              <p className="mt-1.5 flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                <Icon name="user" className="h-4 w-4 text-slate-600" />
                {t('triage.history.assignedTo', { name: s.assignedTo.name })}
                {lastTask && <StatusChip kind="task" status={lastTask.action.slice('task.'.length)} />}
              </p>
            ) : (
              <p className="mt-1.5 text-slate-600">{t('triage.history.taskNone')}</p>
            )}
          </div>
          {history.loading && <Loading />}
          {history.error && !history.data && <ErrorBox message={errorMessage(history.error, t('common.offlineError'))} onRetry={history.reload} />}
          {history.data && history.data.length === 0 && <p className="mt-3 text-sm text-slate-600">{t('triage.history.empty')}</p>}
          {history.data && history.data.length > 0 && (
            <ol className="ml-1.5 mt-4 space-y-4 border-l-2 border-slate-200 pl-5">
              {[...history.data].sort((a, b) => a.createdAt - b.createdAt).map((h) => (
                <li key={h.id} className="relative text-sm">
                  <span className="absolute -left-[1.72rem] top-1 h-3 w-3 rounded-full border-2 border-white bg-teal-600 ring-1 ring-teal-200" aria-hidden="true" />
                  <p className="font-semibold text-slate-900">{t(activityLabelKey(h.action))}</p>
                  <p className="text-xs text-slate-600">{h.actorName} · {formatDateTime(h.createdAt, lang)}</p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}

// ── /control/sos/new — log a request that came by phone or SMS ───────────────
export function PhoneRequest() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const staff = useSession((s) => s.staff);
  const tree = useApi((signal) => request('geoTree', { signal }), [], { cacheKey: 'geoTree' });
  const villages = useMemo(
    () => (tree.data ?? []).flatMap((d) => d.blocks.flatMap((b) => b.gps.flatMap((g) => g.villages.map((v) => ({ ...v, gp: lang === 'or' ? g.nameOr : g.name }))))),
    [tree.data, lang],
  );
  const [f, setF] = useState<PhoneRequestForm>(emptyPhoneRequest);
  const [errors, setErrors] = useState<ReturnType<typeof validatePhoneRequest>>({});
  const [busy, setBusy] = useState(false);
  const [apiErr, setApiErr] = useState<string | null>(null);

  if (!canTriage(staff?.role)) {
    return (
      <div className="space-y-3">
        <BackLink />
        <p className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-700"><Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />{t('triage.actions.readOnly')}</p>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs = validatePhoneRequest(f);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    setApiErr(null);
    try {
      const created = await request('createSos', {
        body: {
          clientId: newUuid(),
          villageId: f.villageId,
          type: f.type as SosType,
          peopleCount: Number(f.people),
          vulnerability: f.vulnerability,
          note: f.note.trim() || undefined,
          callbackPhone: normalisePhone(f.phone),
        },
      });
      navigate(`/control/sos/${created.id}`);
    } catch (err) {
      setApiErr(errorMessage(err, t('common.offlineError')));
    } finally {
      setBusy(false);
    }
  };

  const err = (k: keyof typeof errors) => (errors[k] ? t(errors[k]!) : undefined);

  return (
    <div className="space-y-4">
      <BackLink />
      <PageHeader title={t('triage.phone.title')} subtitle={t('triage.phone.subtitle')} />
      <Card className="max-w-2xl">
        <form onSubmit={submit} noValidate className="space-y-5">
          <div>
            <label htmlFor="village" className="block text-sm font-semibold text-slate-900">{t('triage.phone.village')}</label>
            {tree.loading && <Loading />}
            <select id="village" className={inputCls} value={f.villageId} onChange={(e) => setF({ ...f, villageId: e.target.value })} aria-describedby="village-err">
              <option value="">{t('triage.phone.villagePick')}</option>
              {villages.map((v) => <option key={v.id} value={v.id}>{lang === 'or' ? v.nameOr : v.name} · {v.gp}</option>)}
            </select>
            <FieldError id="village-err" message={err('villageId')} />
          </div>
          <div>
            <label htmlFor="caller" className="block text-sm font-semibold text-slate-900">{t('triage.phone.caller')}</label>
            <div className="mt-1 flex items-stretch">
              <span className="inline-flex min-h-touch items-center rounded-l-xl border border-r-0 border-slate-300 bg-slate-50 px-3 text-base font-semibold text-slate-700">+91</span>
              <input id="caller" type="tel" inputMode="numeric" autoComplete="off" value={f.phone}
                onChange={(e) => setF({ ...f, phone: e.target.value.replace(/[^\d ]/g, '').slice(0, 11) })}
                aria-describedby="caller-hint caller-err"
                className="block min-h-touch w-full min-w-0 rounded-r-xl border border-slate-300 bg-white px-3 text-base text-slate-900 transition-colors focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20" />
            </div>
            <p id="caller-hint" className="mt-1 text-xs text-slate-600">{t('triage.phone.callerHint')}</p>
            <FieldError id="caller-err" message={err('phone')} />
          </div>
          <fieldset>
            <legend className="text-sm font-semibold text-slate-900">{t('triage.phone.type')}</legend>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {SOS_TYPE.map((ty) => (
                <button key={ty} type="button" aria-pressed={f.type === ty} onClick={() => setF({ ...f, type: ty })}
                  className={`inline-flex min-h-touch items-center gap-2 rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 ${f.type === ty ? 'border-red-600 bg-red-50 text-red-700' : 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50'}`}>
                  <Icon name={SOS_TYPE_ICON[ty]} className="h-4 w-4 shrink-0" />
                  {t(`triage.typeLabel.${ty}`)}
                </button>
              ))}
            </div>
            <FieldError id="type-err" message={err('type')} />
          </fieldset>
          <div>
            <label htmlFor="people" className="block text-sm font-semibold text-slate-900">{t('triage.phone.people')}</label>
            <input id="people" type="number" min={1} max={200} inputMode="numeric" value={f.people} onChange={(e) => setF({ ...f, people: e.target.value })}
              aria-describedby="people-err" className={`${inputCls} max-w-[10rem]`} />
            <FieldError id="people-err" message={err('people')} />
          </div>
          <fieldset>
            <legend className="text-sm font-semibold text-slate-900">{t('triage.phone.vulnerable')}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {(['elderly', 'disability', 'pregnant', 'children'] as const).map((k) => (
                <label key={k} className="flex min-h-touch cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 text-slate-900 transition-colors hover:bg-slate-50 has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50">
                  <input type="checkbox" className="h-5 w-5 accent-teal-700" checked={f.vulnerability[k]}
                    onChange={(e) => setF({ ...f, vulnerability: { ...f.vulnerability, [k]: e.target.checked } })} />
                  {t(`profile.${k}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="note" className="block text-sm font-semibold text-slate-900">{t('triage.phone.note')}</label>
            <textarea id="note" rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} aria-describedby="note-err"
              className={`${inputCls} py-2`} />
            <FieldError id="note-err" message={err('note')} />
          </div>
          {apiErr && <ErrorBox message={apiErr} />}
          <button type="submit" disabled={busy} className={`${btn.primary} w-full sm:w-auto`}>
            <Icon name="phone" />{busy ? t('triage.phone.submitting') : t('triage.phone.submit')}
          </button>
        </form>
      </Card>
    </div>
  );
}
