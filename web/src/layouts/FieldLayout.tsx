import { Outlet } from 'react-router';
import { BottomNav, type NavItem } from '../components/BottomNav';
import { DrillBanner } from '../components/DrillBanner';
import { useSession } from '../state/session';
import { TopBar } from './TopBar';
import { UserChip } from './UserChip';

/** Field app shell for volunteers and shelter managers. */
export function FieldLayout() {
  const role = useSession((s) => s.staff?.role);
  const nav: NavItem[] =
    role === 'shelter_manager'
      ? [{ to: '/field/shelter', labelKey: 'nav.shelter', icon: 'shelter' }]
      : [
          { to: '/field', labelKey: 'nav.tasks', icon: 'tasks', end: true },
          { to: '/field/register-resident', labelKey: 'nav.registerResident', icon: 'userPlus' },
        ];
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-bg shadow-sm">
      <TopBar />
      <DrillBanner />
      <div className="border-b border-line bg-white px-4 py-2">
        <UserChip tone="light" />
      </div>
      <main className="flex-1 px-4 py-4">
        <Outlet />
      </main>
      <BottomNav items={nav} />
    </div>
  );
}
