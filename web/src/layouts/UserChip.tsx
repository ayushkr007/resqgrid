import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Icon } from '../components/Icon';
import { useSession } from '../state/session';

/** Signed-in staff user: role + area, with Switch account and Log out. */
export function UserChip({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const staff = useSession((s) => s.staff);
  const logout = useSession((s) => s.logout);
  if (!staff) return null;

  const muted = tone === 'dark' ? 'text-[#B8C2DA]' : 'text-muted';
  const btn =
    tone === 'dark'
      ? 'border-white/30 text-white hover:bg-white/10'
      : 'border-line bg-white text-ink hover:bg-bg';

  const leave = () => {
    logout();
    navigate('/control/login', { replace: true });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2">
        <Icon name="user" className={`mt-0.5 h-5 w-5 shrink-0 ${muted}`} />
        <div className="min-w-0">
          <p className={`text-[11px] ${muted}`}>{t('user.signedInAs')}</p>
          <p className="break-words text-sm font-semibold leading-snug">
            {t(`user.role.${staff.role}`)} · {staff.jurisdiction.name}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={leave} className={`inline-flex min-h-touch flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold ${btn}`}>
          <Icon name="swap" className="h-4 w-4 shrink-0" />
          {t('user.switch')}
        </button>
        <button type="button" onClick={leave} className={`inline-flex min-h-touch flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold ${btn}`}>
          <Icon name="logout" className="h-4 w-4 shrink-0" />
          {t('user.logout')}
        </button>
      </div>
    </div>
  );
}
