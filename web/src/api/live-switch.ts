import type { RouteKey } from '@resqgrid/contracts';

/**
 * Routes confirmed live at an integration checkpoint. Everything else is served by MSW mocks
 * while VITE_API_MODE=mock. Add keys here as each checkpoint (IC-1 … IC-4) passes;
 * remove them again within 2 minutes if a module fails its checkpoint (rollback rule).
 */
export const LIVE_ROUTES: ReadonlySet<RouteKey> = new Set<RouteKey>([
  // IC-1: 'health', 'login', 'demoSwitch', 'citizenOtp', 'citizenVerify', 'guest', 'listVillages', 'geoTree',
]);

export const apiMode = (): 'mock' | 'live' => (import.meta.env.VITE_API_MODE === 'live' ? 'live' : 'mock');

export const isLive = (key: RouteKey): boolean => apiMode() === 'live' || LIVE_ROUTES.has(key);
