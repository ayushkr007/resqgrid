import { Outlet } from 'react-router';
import { SEED } from '@resqgrid/contracts';
import { ConnectivityChip } from '../components/ConnectivityChip';
import { DrillBanner } from '../components/DrillBanner';
import { LanguageToggle } from '../components/LanguageToggle';
import { Sidebar } from '../components/Sidebar';
import type { NavItem } from '../components/BottomNav';
import { UserChip } from './UserChip';

const NAV: NavItem[] = [
  { to: '/control', labelKey: 'nav.dashboard', icon: 'dashboard', end: true },
  { to: '/control/alerts/new', labelKey: 'nav.newAlert', icon: 'megaphone' },
  { to: '/control/shelters', labelKey: 'nav.sheltersAcks', icon: 'shelter' },
  { to: `/control/village/${SEED.villageA}`, labelKey: 'nav.timeline', icon: 'clock' },
];

/** Laptop control room: navy sidebar + content. Sidebar stacks above content under 768 px. */
export function ControlLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <DrillBanner />
      <div className="flex flex-1 flex-col md:flex-row">
        <Sidebar items={NAV} footer={<UserChip />} />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-end gap-3 border-b border-line bg-white px-6 py-2">
            <ConnectivityChip tone="light" />
            <LanguageToggle tone="light" />
          </div>
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
