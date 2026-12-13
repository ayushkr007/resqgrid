import { lazy, Suspense } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { homePathFor, isControlRole, isFieldRole, useSession } from '../state/session';

function expired(expiresAt: number | null): boolean {
  return expiresAt !== null && expiresAt <= Date.now();
}

/** Control-room routes: DEO (collector role), DEOC operator or Block officer only. */
export function RequireControl() {
  const { actorKind, staff, expiresAt } = useSession();
  const location = useLocation();
  if (actorKind !== 'staff' || !isControlRole(staff?.role) || expired(expiresAt)) {
    return <Navigate to="/control/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

/** Field routes: volunteer or shelter manager only. */
export function RequireField() {
  const { actorKind, staff, expiresAt } = useSession();
  const location = useLocation();
  if (actorKind !== 'staff' || !isFieldRole(staff?.role) || expired(expiresAt)) {
    return <Navigate to="/control/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

// The public landing page is its own chunk, so the citizen, field and control apps don't load it.
const Landing = lazy(() => import('../surfaces/landing/Landing'));

/** The public landing page, loaded on demand. */
export function LandingPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <Landing />
    </Suspense>
  );
}

/**
 * "/" — anyone with a session goes straight to their app (plan section 10, item 3), so an
 * installed phone still opens on Home, offline too. Visitors with no session see the landing page.
 */
export function RootRedirect() {
  const s = useSession();
  if (s.actorKind === null) return <LandingPage />;
  return <Navigate to={homePathFor(s)} replace />;
}

/** Citizen screens after setup: a citizen or guest with a village. Otherwise back to setup. */
export function RequireResident() {
  const { actorKind, citizen, villageId, expiresAt } = useSession();
  const village = citizen?.villageId ?? villageId;
  if ((actorKind !== 'citizen' && actorKind !== 'guest') || expired(expiresAt)) return <Navigate to="/setup" replace />;
  if (!village) return <Navigate to="/setup/village" replace />;
  return <Outlet />;
}
