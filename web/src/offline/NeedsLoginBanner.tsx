import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { btn } from '../components/ui';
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
    <div role="alert" className="rounded-xl border-2 border-amber bg-orange-50 p-3 text-sm text-orange-800">
      <p className="flex items-start gap-2 font-semibold">
        <Icon name="key" className="mt-0.5 h-4 w-4 shrink-0" />
        {t('offline.needsLogin')}
      </p>
      <Link to={to} className={`${btn.primary} mt-2`}>
        {t('offline.login')}
      </Link>
    </div>
  );
}
