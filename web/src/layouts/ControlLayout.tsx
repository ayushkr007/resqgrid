import { Outlet } from 'react-router';
import { ConnectivityChip } from '../components/ConnectivityChip';
import { DrillBanner } from '../components/DrillBanner';
import { LanguageToggle } from '../components/LanguageToggle';
import { Sidebar } from '../components/Sidebar';
import type { NavItem } from '../components/BottomNav';
import { UserChip } from './UserChip';

const NAV: NavItem[] = [
  { to: '/control', labelKey: 'nav.dashboard', icon: 'dashboard', end: true },
  { to: '/control/alerts', labelKey: 'nav.newAlert', icon: 'megaphone' },
  { to: '/control/shelters', labelKey: 'nav.sheltersAcks', icon: 'shelter' },
  { to: '/control/village', labelKey: 'nav.timeline', icon: 'clock' },
];

/**
 * Laptop control room: fixed navy sidebar on the left, content filling the rest of the width.
 * The drill notice heads the content column on laptops (so the sidebar can run full height) and the page on phones.
 * Under 768 px the sidebar stacks above the content.
 */
export function ControlLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg md:flex-row">
      <div className="md:hidden"><DrillBanner /></div>
      <Sidebar items={NAV} footer={<UserChip />} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="hidden md:block"><DrillBanner /></div>
        <div className="flex items-center justify-end gap-3 border-b border-slate-200 bg-white/90 px-4 py-2 backdrop-blur md:px-8 xl:px-10">
          <ConnectivityChip tone="light" />
          <LanguageToggle tone="light" />
        </div>
        <main className="w-full max-w-[1760px] flex-1 px-4 py-6 md:px-8 md:py-8 xl:px-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
