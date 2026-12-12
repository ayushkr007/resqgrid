import { Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BottomNav, type NavItem } from '../components/BottomNav';
import { DrillBanner } from '../components/DrillBanner';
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
        // Phase 3 puts the large red SOS button here, always above the tab bar.
        <div className="sticky bottom-[56px] px-4 pb-2" data-slot="sos">
          <p className="rounded-xl border border-dashed border-line bg-white px-4 py-3 text-center text-sm text-muted">
            {t('placeholder.sosSlot')}
          </p>
        </div>
      )}
      {!inSetup && <BottomNav items={NAV} />}
    </div>
  );
}
