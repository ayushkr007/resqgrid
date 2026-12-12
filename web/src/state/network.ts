import { create } from 'zustand';

interface NetworkState {
  online: boolean;
  /** Items in the offline outbox still waiting for the server (pending + syncing). */
  pendingCount: number;
  lastSyncedAt: number | null;
  /** The server answered 401 while syncing: everything stays queued until the user logs in again. */
  needsLogin: boolean;
  setOnline: (online: boolean) => void;
  setPendingCount: (n: number) => void;
  markSynced: (at?: number) => void;
  setNeedsLogin: (v: boolean) => void;
}

export const useNetwork = create<NetworkState>((set) => ({
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  pendingCount: 0,
  lastSyncedAt: null,
  needsLogin: false,
  setOnline: (online) => set({ online }),
  setPendingCount: (pendingCount) => set({ pendingCount }),
  markSynced: (at = Date.now()) => set({ lastSyncedAt: at }),
  setNeedsLogin: (needsLogin) => set({ needsLogin }),
}));

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => useNetwork.getState().setOnline(true));
  window.addEventListener('offline', () => useNetwork.getState().setOnline(false));
}
