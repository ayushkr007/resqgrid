import {
  CreateSosReq, IndianMobile, type CreateSosReq as CreateSosReqT, type HouseholdProfile, type SosType, type Vulnerability,
} from '@resqgrid/contracts';

export const SOS_TYPES: readonly SosType[] = ['evacuation', 'medical', 'food_water', 'trapped', 'other'];
export const VULNERABILITY_KEYS = ['elderly', 'disability', 'pregnant', 'children'] as const;

/** Vulnerability flags pre-filled from the household profile (citizens); all off otherwise. */
export function vulnerabilityFromProfile(profile: Partial<HouseholdProfile> | null | undefined): Vulnerability {
  return {
    elderly: !!profile?.elderly,
    disability: !!profile?.disability,
    pregnant: !!profile?.pregnant,
    children: !!profile?.children,
  };
}

export interface GpsFix { lat: number; lng: number }

/** GPS is only used inside the range the API accepts (India); anything else falls back to the village. */
export function usableGps(fix: GpsFix | null | undefined): GpsFix | null {
  if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return null;
  if (fix.lat < 6 || fix.lat > 38 || fix.lng < 68 || fix.lng > 98) return null;
  return { lat: Math.round(fix.lat * 1e5) / 1e5, lng: Math.round(fix.lng * 1e5) / 1e5 };
}

export interface SosForm {
  type: SosType | null;
  peopleCount: number;
  vulnerability: Vulnerability;
  note: string;
  /** Volunteer only: the resident's number for call-back. */
  callbackPhone: string;
}

export const clampPeople = (n: number): number => Math.min(200, Math.max(1, Math.round(Number.isFinite(n) ? n : 1)));

/**
 * The SOS payload sent through the outbox. Only real GPS goes in lat/lng; without it the server
 * places the SOS at the village. Returns the contract errors instead of throwing.
 */
export function buildSosPayload(
  form: SosForm,
  opts: { clientId: string; villageId: string; gps: GpsFix | null; allowCallback: boolean },
): { ok: true; payload: CreateSosReqT } | { ok: false; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  if (!form.type) fields.type = 'required';
  const phone = form.callbackPhone.replace(/\D/g, '');
  if (opts.allowCallback && phone && !IndianMobile.safeParse(phone).success) fields.callbackPhone = 'invalid';
  if (Object.keys(fields).length) return { ok: false, fields };

  const gps = usableGps(opts.gps);
  const note = form.note.trim();
  const candidate = {
    clientId: opts.clientId,
    villageId: opts.villageId,
    type: form.type!,
    peopleCount: clampPeople(form.peopleCount),
    vulnerability: form.vulnerability,
    ...(gps ? { lat: gps.lat, lng: gps.lng } : {}),
    ...(note ? { note: note.slice(0, 500) } : {}),
    ...(opts.allowCallback && phone ? { callbackPhone: phone } : {}),
  };
  const parsed = CreateSosReq.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) fields[issue.path.join('.') || '_'] = issue.message;
    return { ok: false, fields };
  }
  return { ok: true, payload: parsed.data };
}

/**
 * Body of the "Send by SMS instead" message. Plain ASCII so it fits one SMS and any phone can
 * send it; the control room types it in as a phone-logged SOS.
 */
export function smsBody(p: { type: SosType | null; peopleCount: number; villageName: string; vulnerability: Vulnerability; gps: GpsFix | null }): string {
  const vul = VULNERABILITY_KEYS.filter((k) => p.vulnerability[k]);
  const gps = usableGps(p.gps);
  return [
    'SOS',
    (p.type ?? 'help').toUpperCase().replace('_', ' '),
    `${clampPeople(p.peopleCount)} people`,
    p.villageName,
    vul.length ? `vulnerable: ${vul.join(', ')}` : null,
    gps ? `GPS ${gps.lat},${gps.lng}` : null,
  ].filter(Boolean).join('; ');
}

/** sms: link, or null when no control-room number is configured. */
export function smsHref(number: string | undefined, body: string): string | null {
  const n = (number ?? '').replace(/[^\d+]/g, '');
  if (!n) return null;
  return `sms:${n}?body=${encodeURIComponent(body)}`;
}
