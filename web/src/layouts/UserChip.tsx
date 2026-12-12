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

  const muted = tone === 'dark' ? 'text-slate-300' : 'text-muted';
  // Same shapes as btn.secondary / btn.danger; on the navy sidebar they use light-on-dark colours.
  const shape = 'inline-flex min-h-touch flex-1 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition-[background-color,border-color,transform] duration-150 hover:-translate-y-px active:translate-y-0 motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400';
  const switchCls = tone === 'dark' ? `${shape} border-white/25 text-white hover:border-white/50 hover:bg-white/10` : `${shape} border-slate-300 bg-white text-slate-900 shadow-sm hover:border-teal-600 hover:bg-teal-50/60 [&_svg]:text-teal-700`;
  const logoutCls = tone === 'dark' ? `${shape} border-red-300/40 text-red-200 hover:border-red-300/70 hover:bg-red-500/15` : `${shape} border-red-300 bg-white text-red-700 shadow-sm hover:border-red-500 hover:bg-red-50`;

  const leave = () => {
    logout();
    navigate('/control/login', { replace: true });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2">
        <Icon name="user" className={`mt-0.5 h-5 w-5 shrink-0 ${muted}`} />
        <div className="min-w-0">
          <p className={`text-xs ${muted}`}>{t('user.signedInAs')}</p>
          <p className="break-words text-sm font-semibold leading-snug">
            {t(`user.role.${staff.role}`)} · {staff.jurisdiction.name}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={leave} className={switchCls}>
          <Icon name="swap" className="h-4 w-4 shrink-0" />
          {t('user.switch')}
        </button>
        <button type="button" onClick={leave} className={logoutCls}>
          <Icon name="logout" className="h-4 w-4 shrink-0" />
          {t('user.logout')}
        </button>
      </div>
    </div>
  );
}
