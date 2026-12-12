import { useEffect, type ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { apiMode } from '../api/live-switch';
import { startSync } from '../offline/sync';

/** Starts the offline outbox once the app is on screen (after MSW in mock mode). */
function SyncBoot() {
  useEffect(() => {
    startSync().catch((e: unknown) => console.error('Offline sync could not start', e));
  }, []);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <SyncBoot />
      {children}
    </I18nextProvider>
  );
}

/**
 * Runs before the first render.
 * - Mock mode: start MSW first, so no request escapes before the mocks are ready.
 * - Production build in live mode: register the PWA service worker (offline app shell).
 *   Both workers want scope "/", so the PWA worker is never registered in mock mode.
 */
export async function bootstrap(): Promise<void> {
  if (apiMode() === 'mock') {
    const { startMocks } = await import('../mocks/browser');
    await startMocks();
    return;
  }
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const { registerSW } = await import('virtual:pwa-register');
    const { appWorkerControls, useNetwork } = await import('../state/network');
    registerSW({ immediate: true, onOfflineReady: () => useNetwork.getState().setOfflineReady(true) });
    navigator.serviceWorker.ready
      .then(() => { if (appWorkerControls()) useNetwork.getState().setOfflineReady(true); })
      .catch(() => undefined);
  }
}
