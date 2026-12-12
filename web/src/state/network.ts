import { create } from 'zustand';

interface NetworkState {
  online: boolean;
  /** Items in the offline outbox not yet confirmed by the server (filled in Phase 3). */
  pendingCount: number;
  lastSyncedAt: number | null;
  setOnline: (online: boolean) => void;
  setPendingCount: (n: number) => void;
  markSynced: (at?: number) => void;
}

export const useNetwork = create<NetworkState>((set) => ({
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  pendingCount: 0,
  lastSyncedAt: null,
  setOnline: (online) => set({ online }),
  setPendingCount: (pendingCount) => set({ pendingCount }),
  markSynced: (at = Date.now()) => set({ lastSyncedAt: at }),
}));

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => useNetwork.getState().setOnline(true));
  window.addEventListener('offline', () => useNetwork.getState().setOnline(false));
}
