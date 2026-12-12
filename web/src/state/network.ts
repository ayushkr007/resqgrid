import { create } from 'zustand';

interface NetworkState {
  online: boolean;
  /** Items in the offline outbox still waiting for the server (pending + syncing). */
  pendingCount: number;
  lastSyncedAt: number | null;
  /** The server answered 401 while syncing: everything stays queued until the user logs in again. */
  needsLogin: boolean;
  /** The service worker controls this page: the app will open with no network. */
  offlineReady: boolean;
  setOnline: (online: boolean) => void;
  setPendingCount: (n: number) => void;
  markSynced: (at?: number) => void;
  setNeedsLogin: (v: boolean) => void;
  setOfflineReady: (v: boolean) => void;
}

/** True only when the app's own offline worker (/sw.js) controls the page — not the MSW mock worker. */
export function appWorkerControls(): boolean {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  const c = navigator.serviceWorker.controller;
  return c !== null && new URL(c.scriptURL).pathname === '/sw.js';
}

export const useNetwork = create<NetworkState>((set) => ({
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  pendingCount: 0,
  lastSyncedAt: null,
  needsLogin: false,
  offlineReady: appWorkerControls(),
  setOnline: (online) => set({ online }),
  setPendingCount: (pendingCount) => set({ pendingCount }),
  markSynced: (at = Date.now()) => set({ lastSyncedAt: at }),
  setNeedsLogin: (needsLogin) => set({ needsLogin }),
  setOfflineReady: (offlineReady) => set({ offlineReady }),
}));

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => useNetwork.getState().setOnline(true));
  window.addEventListener('offline', () => useNetwork.getState().setOnline(false));
  // A worker that takes control after load (first visit) also makes the app offline-ready.
  navigator.serviceWorker?.addEventListener('controllerchange', () => useNetwork.getState().setOfflineReady(appWorkerControls()));
}
