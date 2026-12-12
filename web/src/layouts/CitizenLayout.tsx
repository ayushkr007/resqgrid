import { Link, Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BottomNav, type NavItem } from '../components/BottomNav';
import { DrillBanner } from '../components/DrillBanner';
import { Icon } from '../components/Icon';
import { TopBar } from './TopBar';

const NAV: NavItem[] = [
  { to: '/home', labelKey: 'nav.home', icon: 'home' },
  { to: '/guidance', labelKey: 'nav.guidance', icon: 'book' },
  { to: '/shelters', labelKey: 'nav.shelters', icon: 'shelter' },
  { to: '/my-requests', labelKey: 'nav.myRequests', icon: 'list' },
];

/** Citizen phone shell. Setup screens (/setup…) hide the bottom nav. */
export function CitizenLayout() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const inSetup = pathname.startsWith('/setup');
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-bg shadow-sm">
      <TopBar />
      <DrillBanner />
      <main className="flex-1 px-4 py-4">
        <Outlet />
      </main>
      {pathname === '/home' && (
        // Always above the tab bar, so help is one tap away from anywhere on the home screen.
        <div className="sticky bottom-[56px] z-10 bg-gradient-to-t from-bg via-bg/95 to-transparent px-4 pb-2 pt-3">
          <Link
            to="/sos"
            className="flex min-h-[64px] w-full items-center justify-center gap-3 rounded-2xl bg-red px-4 text-xl font-bold text-white shadow-lg"
          >
            <Icon name="sos" className="h-7 w-7" />
            {t('sos.button')}
          </Link>
        </div>
      )}
      {!inSetup && <BottomNav items={NAV} />}
    </div>
  );
}
