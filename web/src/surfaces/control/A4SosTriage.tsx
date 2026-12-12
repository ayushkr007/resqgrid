import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { SOS_PRIORITY, SOS_TYPE, type EscalateTo, type SosDTO, type SosPriority, type SosType } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { MapView } from '../../components/MapView';
import { StatusChip } from '../../components/StatusChip';
import { btn, Card, ErrorBox, FieldError, inputCls, Loading } from '../../components/ui';
import { formatDateTime } from '../../lib/format';
import { useLang } from '../../lib/useLang';
import { newUuid, useSession } from '../../state/session';
import { activityLabelKey } from './activityLabels';
import { PriorityBadge, SosTypeLabel, SourceBadge, VulnChips } from './sosBits';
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
    <div className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-2 py-1.5 text-sm">
      <dt className="font-semibold text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function RoutedBanner({ to }: { to: EscalateTo }) {
  const { t } = useTranslation();
  return (
    <p role="status" className="flex items-start gap-2 rounded-xl border border-[#9B1C1C] bg-[#FBDADA] px-3 py-2 text-sm font-semibold text-[#9B1C1C]">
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
    <div className="space-y-4">
      <BackLink />
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-2xl font-bold">{t('triage.title')}</h1>
        <StatusChip kind="sos" status={s.status} />
        <PriorityBadge priority={s.priority} />
        <SourceBadge source={s.source} />
      </header>
      {escalatedTo && <RoutedBanner to={escalatedTo} />}

      <div className="grid gap-4 xl:grid-cols-3">
        {/* Left: details */}
        <Card aria-labelledby="details-title" className="min-w-0">
          <h2 id="details-title" className="text-lg font-bold">{t('triage.details')}</h2>
          <dl className="mt-2 divide-y divide-line">
            <Row label={t('triage.type')}><SosTypeLabel type={s.type} /></Row>
            <Row label={t('triage.people')}>{t('triage.peopleValue', { n: s.peopleCount })}</Row>
            <Row label={t('triage.vulnerable')}><VulnChips v={s.vulnerability} empty={t('triage.none')} /></Row>
            <Row label={t('triage.source')}><SourceBadge source={s.source} /></Row>
            <Row label={t('triage.callback')}>
              {s.callbackPhone ? (
                <a href={`tel:${s.callbackPhone.replace(/[^\d+]/g, '')}`} className="inline-flex min-h-touch items-center gap-1.5 font-semibold text-blue underline">
                  <Icon name="phone" className="h-4 w-4" />{s.callbackPhone}
                </a>
              ) : (
                <span className="text-muted">{t('triage.noNumber')}</span>
              )}
            </Row>
            <Row label={t('triage.received')}>{formatDateTime(s.receivedAt, lang)}</Row>
            <Row label={t('triage.waiting')}>{s.status === 'resolved' || s.status === 'duplicate' ? '—' : waiting(s.receivedAt, now, lang)}</Row>
            <Row label={t('triage.phone.village')}>{s.villageName}</Row>
            {s.note && <Row label={t('triage.note')}>{s.note}</Row>}
          </dl>
          <h3 className="mt-3 text-sm font-semibold text-muted">{t('triage.location')}</h3>
          {s.lat === null && <p className="text-xs text-muted">{t('triage.noGps')}</p>}
          <div className="mt-2">
            <MapView sos={mapSos} focus={point ? { ...point, zoom: 14 } : undefined} heightClass="h-[220px]" showLegend={false} />
          </div>
        </Card>

        {/* Middle: actions */}
        <Card aria-labelledby="actions-title" className="min-w-0">
          <h2 id="actions-title" className="text-lg font-bold">{t('triage.actions.title')}</h2>
          {!canTriage(role) ? (
            <p className="mt-2 rounded-xl bg-[#E3E8F2] px-3 py-2 text-sm font-semibold text-[#23304F]">{t('triage.actions.readOnly')}</p>
          ) : actions.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{t('triage.actions.none')}</p>
          ) : (
            <div className="mt-3 space-y-4">
              {actions.includes('verify') && (
                <button type="button" disabled={busy} className={`${btn.secondary} w-full`}
                  onClick={() => void run(async () => { await request('verifySos', { params: { id: s.id } }); return t('triage.actions.verifyDone'); })}>
                  <Icon name="check" />{t('triage.actions.verify')}
                </button>
              )}

              {(actions.includes('assign') || actions.includes('verifyAssign')) && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-bold">{t('triage.actions.assignTitle')}</legend>
                  {vols.loading && <Loading />}
                  {vols.error && <ErrorBox message={errorMessage(vols.error, t('common.offlineError'))} onRetry={vols.reload} />}
                  {vols.data?.length === 0 && <p className="text-sm text-muted">{t('triage.actions.volunteersEmpty')}</p>}
                  <ul className="space-y-1.5">
                    {vols.data?.map((v) => (
                      <li key={v.id}>
                        <label className={`flex min-h-touch cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 ${volunteerId === v.id ? 'border-navy bg-[#F5F7FB]' : 'border-line'}`}>
                          <input type="radio" name="volunteer" value={v.id} checked={volunteerId === v.id} onChange={() => setVolunteerId(v.id)} className="h-5 w-5" />
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold">{v.name}</span>
                            <span className="block text-xs text-muted">
                              {v.villageName}{v.distanceM !== null ? ` · ${distanceLabel(v.distanceM)}` : ''} · {t('triage.actions.openTasks', { n: v.openTasks })}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <label className="block text-sm font-semibold" htmlFor="priority">{t('triage.priorityLabel')}</label>
                  <select id="priority" className={inputCls} value={priority || s.priority} onChange={(e) => setPriority(e.target.value as SosPriority)}>
                    {SOS_PRIORITY.map((p) => <option key={p} value={p}>{t(`triage.priority.${p}`)}</option>)}
                  </select>
                  <button type="button" disabled={busy} className={`${btn.primary} w-full`} onClick={() => doAssign(actions.includes('verifyAssign') && !actions.includes('assign'))}>
                    <Icon name="user" />{actions.includes('assign') ? t('triage.actions.assign') : t('triage.actions.verifyAssign')}
                  </button>
                </fieldset>
              )}

              {actions.includes('duplicate') && (
                <fieldset className="space-y-2 border-t border-line pt-3">
                  <legend className="sr-only">{t('triage.actions.duplicate')}</legend>
                  <label htmlFor="dup" className="block text-sm font-semibold">{t('triage.actions.duplicatePick')}</label>
                  {duplicateCandidates.length === 0 ? (
                    <p className="text-sm text-muted">{t('triage.actions.duplicateNone')}</p>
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
                <div className="border-t border-line pt-3">
                  {!showEscalate ? (
                    <button type="button" disabled={busy} className={`${btn.secondary} w-full`} onClick={() => setShowEscalate(true)}>
                      <Icon name="alert" />{t('triage.actions.escalate')}
                    </button>
                  ) : (
                    <form onSubmit={doEscalate} className="space-y-2" noValidate>
                      <h3 className="text-sm font-bold">{t('triage.actions.escalateTitle')}</h3>
                      <fieldset className="flex flex-wrap gap-2">
                        <legend className="mb-1 text-sm font-semibold">{t('triage.actions.escalateTo')}</legend>
                        {(['seoc', 'collector'] as const).map((to) => (
                          <label key={to} className={`flex min-h-touch cursor-pointer items-center gap-2 rounded-xl border px-3 ${escTo === to ? 'border-navy bg-[#F5F7FB]' : 'border-line'}`}>
                            <input type="radio" name="escto" checked={escTo === to} onChange={() => setEscTo(to)} className="h-5 w-5" />
                            {t(to === 'seoc' ? 'triage.actions.toSeoc' : 'triage.actions.toCollector')}
                          </label>
                        ))}
                      </fieldset>
                      <label htmlFor="reason" className="block text-sm font-semibold">{t('triage.actions.reason')}</label>
                      <textarea id="reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} aria-describedby="reason-err reason-hint"
                        className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-base focus:border-blue" />
                      <p id="reason-hint" className="text-xs text-muted">{t('triage.actions.reasonHint')}</p>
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
          {busy && <p className="mt-3 text-sm text-muted" role="status">{t('triage.actions.working')}</p>}
          {msg && (
            <p role={msg.kind === 'err' ? 'alert' : 'status'}
              className={`mt-3 rounded-xl px-3 py-2 text-sm font-semibold ${msg.kind === 'ok' ? 'bg-[#DDF3E4] text-[#14652F]' : 'bg-[#FBDADA] text-[#9B1C1C]'}`}>
              {msg.text}
            </p>
          )}
        </Card>

        {/* Right: history */}
        <Card aria-labelledby="history-title" className="min-w-0">
          <h2 id="history-title" className="text-lg font-bold">{t('triage.history.title')}</h2>
          <div className="mt-2 rounded-xl bg-bg px-3 py-2 text-sm">
            <p className="font-semibold">{t('triage.history.task')}</p>
            {s.assignedTo ? (
              <p className="mt-1 flex flex-wrap items-center gap-2">
                {t('triage.history.assignedTo', { name: s.assignedTo.name })}
                {lastTask && <StatusChip kind="task" status={lastTask.action.slice('task.'.length)} />}
              </p>
            ) : (
              <p className="mt-1 text-muted">{t('triage.history.taskNone')}</p>
            )}
          </div>
          {history.loading && <Loading />}
          {history.error && !history.data && <ErrorBox message={errorMessage(history.error, t('common.offlineError'))} onRetry={history.reload} />}
          {history.data && history.data.length === 0 && <p className="mt-2 text-sm text-muted">{t('triage.history.empty')}</p>}
          {history.data && history.data.length > 0 && (
            <ol className="mt-3 space-y-3 border-l-2 border-line pl-4">
              {[...history.data].sort((a, b) => a.createdAt - b.createdAt).map((h) => (
                <li key={h.id} className="relative text-sm">
                  <span className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-navy" aria-hidden="true" />
                  <p className="font-semibold">{t(activityLabelKey(h.action))}</p>
                  <p className="text-xs text-muted">{h.actorName} · {formatDateTime(h.createdAt, lang)}</p>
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
        <p className="rounded-xl bg-[#E3E8F2] px-3 py-2 text-sm font-semibold text-[#23304F]">{t('triage.actions.readOnly')}</p>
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
      <header>
        <h1 className="text-2xl font-bold">{t('triage.phone.title')}</h1>
        <p className="text-sm text-muted">{t('triage.phone.subtitle')}</p>
      </header>
      <Card className="max-w-2xl">
        <form onSubmit={submit} noValidate className="space-y-4">
          <div>
            <label htmlFor="village" className="block text-sm font-semibold">{t('triage.phone.village')}</label>
            {tree.loading && <Loading />}
            <select id="village" className={inputCls} value={f.villageId} onChange={(e) => setF({ ...f, villageId: e.target.value })} aria-describedby="village-err">
              <option value="">{t('triage.phone.villagePick')}</option>
              {villages.map((v) => <option key={v.id} value={v.id}>{lang === 'or' ? v.nameOr : v.name} · {v.gp}</option>)}
            </select>
            <FieldError id="village-err" message={err('villageId')} />
          </div>
          <div>
            <label htmlFor="caller" className="block text-sm font-semibold">{t('triage.phone.caller')}</label>
            <div className="mt-1 flex items-stretch">
              <span className="inline-flex min-h-touch items-center rounded-l-lg border border-r-0 border-line bg-bg px-3 text-base text-muted">+91</span>
              <input id="caller" type="tel" inputMode="numeric" autoComplete="off" value={f.phone}
                onChange={(e) => setF({ ...f, phone: e.target.value.replace(/[^\d ]/g, '').slice(0, 11) })}
                aria-describedby="caller-hint caller-err"
                className="block min-h-touch w-full min-w-0 rounded-r-lg border border-line bg-white px-3 text-base focus:border-blue" />
            </div>
            <p id="caller-hint" className="mt-1 text-xs text-muted">{t('triage.phone.callerHint')}</p>
            <FieldError id="caller-err" message={err('phone')} />
          </div>
          <fieldset>
            <legend className="text-sm font-semibold">{t('triage.phone.type')}</legend>
            <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {SOS_TYPE.map((ty) => (
                <button key={ty} type="button" aria-pressed={f.type === ty} onClick={() => setF({ ...f, type: ty })}
                  className={`min-h-touch rounded-xl border-2 px-3 text-sm font-semibold ${f.type === ty ? 'border-red bg-[#FFF5F5] text-[#9B1C1C]' : 'border-line bg-white'}`}>
                  {t(`triage.typeLabel.${ty}`)}
                </button>
              ))}
            </div>
            <FieldError id="type-err" message={err('type')} />
          </fieldset>
          <div>
            <label htmlFor="people" className="block text-sm font-semibold">{t('triage.phone.people')}</label>
            <input id="people" type="number" min={1} max={200} inputMode="numeric" value={f.people} onChange={(e) => setF({ ...f, people: e.target.value })}
              aria-describedby="people-err" className={`${inputCls} max-w-[10rem]`} />
            <FieldError id="people-err" message={err('people')} />
          </div>
          <fieldset>
            <legend className="text-sm font-semibold">{t('triage.phone.vulnerable')}</legend>
            <div className="mt-1 grid gap-1 sm:grid-cols-2">
              {(['elderly', 'disability', 'pregnant', 'children'] as const).map((k) => (
                <label key={k} className="flex min-h-touch items-center gap-3 rounded-lg px-1">
                  <input type="checkbox" className="h-5 w-5" checked={f.vulnerability[k]}
                    onChange={(e) => setF({ ...f, vulnerability: { ...f.vulnerability, [k]: e.target.checked } })} />
                  {t(`profile.${k}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="note" className="block text-sm font-semibold">{t('triage.phone.note')}</label>
            <textarea id="note" rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} aria-describedby="note-err"
              className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-base focus:border-blue" />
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
