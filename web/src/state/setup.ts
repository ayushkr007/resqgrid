import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * C1 sign-up progress between steps. Kept in sessionStorage so a refresh of /setup/otp
 * keeps the code request, but it is gone once the browser tab is closed.
 */
interface SetupState {
  phone: string;
  otpRequestId: string | null;
  expiresAt: number | null;
  /** When the Resend button unlocks (epoch ms). */
  resendAt: number | null;
  /** Present only in demo mode. */
  demoOtp: string | null;
  setPhone: (phone: string) => void;
  setOtpRequest: (r: { otpRequestId: string; expiresAt: number; resendAfterSec: number; demoOtp?: string }) => void;
  clear: () => void;
}

const empty = { phone: '', otpRequestId: null, expiresAt: null, resendAt: null, demoOtp: null };

export const useSetup = create<SetupState>()(
  persist(
    (set) => ({
      ...empty,
      setPhone: (phone) => set({ phone }),
      setOtpRequest: (r) =>
        set({ otpRequestId: r.otpRequestId, expiresAt: r.expiresAt, resendAt: Date.now() + r.resendAfterSec * 1000, demoOtp: r.demoOtp ?? null }),
      clear: () => set(empty),
    }),
    {
      name: 'resqgrid-setup',
      storage: createJSONStorage(() => ({
        getItem: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
        setItem: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } },
        removeItem: (k) => { try { sessionStorage.removeItem(k); } catch { /* ignore */ } },
      })),
      partialize: (s) => ({ phone: s.phone, otpRequestId: s.otpRequestId, expiresAt: s.expiresAt, resendAt: s.resendAt, demoOtp: s.demoOtp }),
    },
  ),
);
