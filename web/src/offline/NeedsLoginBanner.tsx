import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Icon } from '../components/Icon';
import { useNetwork } from '../state/network';
import { useSession } from '../state/session';

/**
 * Shown when the server refused a sync with 401: everything stays queued on the phone and is
 * sent right after the user logs in again (citizens via OTP, staff via the staff login).
 */
export function NeedsLoginBanner() {
  const { t } = useTranslation();
  const needsLogin = useNetwork((s) => s.needsLogin);
  const actorKind = useSession((s) => s.actorKind);
  if (!needsLogin) return null;
  const to = actorKind === 'staff' ? '/control/login' : '/setup/phone';
  return (
    <div role="alert" className="rounded-xl border-2 border-amber bg-[#FDEBD3] p-3 text-sm text-[#8A3B05]">
      <p className="flex items-start gap-2 font-semibold">
        <Icon name="key" className="mt-0.5 h-4 w-4 shrink-0" />
        {t('offline.needsLogin')}
      </p>
      <Link to={to} className="mt-2 inline-flex min-h-touch items-center rounded-xl bg-navy px-4 font-semibold text-white">
        {t('offline.login')}
      </Link>
    </div>
  );
}
