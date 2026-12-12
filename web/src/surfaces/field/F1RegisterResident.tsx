import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { IndianMobile, type CitizenDTO, type HouseholdProfile } from '@resqgrid/contracts';
import { isApiError, request } from '../../api/client';
import { errorMessage, useApi } from '../../api/useApi';
import { Icon } from '../../components/Icon';
import { btn, Card, FieldError, IconTile, inputCls, PageHeader } from '../../components/ui';
import { pickName, useLang } from '../../lib/useLang';
import { useNetwork } from '../../state/network';
import { useSession } from '../../state/session';

const HOUSEHOLD_KEYS = ['fisherfolk', 'farmer', 'elderly', 'disability', 'pregnant', 'children'] as const;
const emptyProfile = (): HouseholdProfile => ({ fisherfolk: false, farmer: false, elderly: false, disability: false, pregnant: false, children: false });

/**
 * Assisted sign-up: a volunteer registers a resident without a smartphone (POST /citizen/assisted).
 * Needs network (it creates an account), unlike SOS and task updates.
 */
export default function F1RegisterResident() {
  const { t } = useTranslation();
  const lang = useLang();
  const online = useNetwork((s) => s.online);
  const staff = useSession((s) => s.staff);
  const villageId = staff?.jurisdiction.type === 'village' ? staff.jurisdiction.id : null;
  const villages = useApi((signal) => request('listVillages', { query: {}, signal }), [], { cacheKey: 'villages' });
  const village = villages.data?.find((v) => v.id === villageId);

  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [profile, setProfile] = useState<HouseholdProfile>(emptyProfile);
  const [errors, setErrors] = useState<{ phone?: string; name?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<CitizenDTO | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const digits = phone.replace(/\D/g, '');
    const next: typeof errors = {};
    if (!IndianMobile.safeParse(digits).success) next.phone = t('setup.phone.invalid');
    if (!name.trim()) next.name = t('field.register.nameRequired');
    if (!online) next.form = t('field.register.offline');
    setErrors(next);
    if (Object.keys(next).length || !villageId) return;
    setBusy(true);
    try {
      const citizen = await request('assistedSignup', { body: { phone: digits, name: name.trim(), villageId, lang, profile } });
      setDone(citizen);
    } catch (err) {
      if (isApiError(err) && (err.code === 'CONFLICT' || err.code === 'DUPLICATE')) setErrors({ phone: t('field.register.duplicate') });
      else if (isApiError(err) && err.code === 'NETWORK') setErrors({ form: t('field.register.offline') });
      else setErrors({ form: errorMessage(err, t('common.offlineError')) });
    } finally {
      setBusy(false);
    }
  }

  function again() {
    setDone(null); setPhone(''); setName(''); setProfile(emptyProfile()); setErrors({});
  }

  if (done) {
    return (
      <div className="space-y-3">
        <p role="status" className="flex flex-col items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-6 text-center font-semibold text-emerald-800 shadow-sm">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-white"><Icon name="check" className="h-6 w-6" /></span>
          <span className="min-w-0 break-words leading-relaxed">{t('field.register.done', { name: done.name ?? '', phone: done.phoneMasked })}</span>
        </p>
        <button type="button" onClick={again} className={`${btn.primary} w-full`}>
          <Icon name="userPlus" />{t('field.register.another')}
        </button>
        <Link to="/field" className={`${btn.secondary} w-full`}>{t('field.task.back')}</Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="flex items-start gap-3">
        <IconTile name="userPlus" className="mt-1" />
        <div className="min-w-0 flex-1">
          <PageHeader title={t('field.register.title')} subtitle={t('field.register.subtitle')} />
        </div>
      </div>

      <Card as="div" className="space-y-4">
      <div>
        <label htmlFor="r-phone" className="block text-sm font-semibold text-slate-900">{t('field.register.phone')}</label>
        <div className="mt-1 flex items-stretch">
          <span className="inline-flex items-center rounded-l-xl border border-r-0 border-slate-300 bg-slate-50 px-3 text-base font-semibold text-slate-600">+91</span>
          <input
            id="r-phone" type="tel" inputMode="numeric" autoComplete="off" maxLength={11} value={phone}
            onChange={(e) => { setPhone(e.target.value.replace(/[^\d ]/g, '')); setErrors((x) => ({ ...x, phone: undefined })); }}
            aria-invalid={!!errors.phone} aria-describedby="r-phone-error"
            className={`${inputCls} mt-0 rounded-l-none`}
          />
        </div>
        <FieldError id="r-phone-error" message={errors.phone} />
      </div>

      <div>
        <label htmlFor="r-name" className="block text-sm font-semibold text-slate-900">{t('field.register.name')}</label>
        <input
          id="r-name" type="text" autoComplete="off" maxLength={80} value={name}
          onChange={(e) => { setName(e.target.value); setErrors((x) => ({ ...x, name: undefined })); }}
          aria-invalid={!!errors.name} aria-describedby="r-name-error" className={inputCls}
        />
        <FieldError id="r-name-error" message={errors.name} />
      </div>

      <p className="flex items-start gap-2 rounded-xl bg-teal-50 px-3 py-2.5 text-sm font-semibold text-teal-900 ring-1 ring-inset ring-teal-200">
        <Icon name="pin" className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
        <span className="min-w-0 flex-1 break-words">{t('field.register.village', { village: village ? pickName(lang, village) : staff?.jurisdiction.name ?? '' })}</span>
      </p>
      </Card>

      <Card as="div">
      <fieldset>
        <legend className="text-xs font-bold uppercase tracking-[0.14em] [&:lang(or)]:tracking-normal text-teal-700">{t('field.register.household')}</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {HOUSEHOLD_KEYS.map((k) => (
            <label key={k} className="flex min-h-touch cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 transition-colors hover:border-teal-600 has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-600">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-teal-700" checked={profile[k]} onChange={(e) => setProfile((p) => ({ ...p, [k]: e.target.checked }))} />
              <span className="min-w-0 flex-1 break-words text-slate-900">{t(`profile.${k}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      </Card>

      {errors.form && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{errors.form}</p>}
      <button type="submit" disabled={busy || !villageId} className={`${btn.primary} ${btn.lg} w-full`}>
        <Icon name="userPlus" />{busy ? t('field.register.saving') : t('field.register.save')}
      </button>
    </form>
  );
}
