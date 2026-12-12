import { Navigate, Outlet, useLocation } from 'react-router';
import { homePathFor, isControlRole, isFieldRole, useSession } from '../state/session';

function expired(expiresAt: number | null): boolean {
  return expiresAt !== null && expiresAt <= Date.now();
}

/** Control-room routes: Collector, DEOC or Block officer only. */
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

/** Sends everyone to where they belong (plan section 10, item 3). */
export function RootRedirect() {
  const s = useSession();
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
