import { RateLimitError } from '@resqgrid/contracts';

export interface RateLimiter {
  /** Counts one hit for `key`; throws RateLimitError once the limit for the window is passed. */
  hit(key: string, now?: number): void;
  reset(): void;
}

/**
 * Small in-memory fixed-window limiter (one API process, so no shared store is needed).
 * Used for the public auth routes, e.g. 3 OTP requests per phone per 10 minutes.
 */
export function createRateLimiter(opts: { limit: number; windowMs: number; message?: string }): RateLimiter {
  const windows = new Map<string, { start: number; count: number }>();
  let lastSweep = 0;

  return {
    hit(key, now = Date.now()) {
      if (now - lastSweep > opts.windowMs) {
        for (const [k, w] of windows) if (now - w.start >= opts.windowMs) windows.delete(k);
        lastSweep = now;
      }
      const w = windows.get(key);
      if (!w || now - w.start >= opts.windowMs) {
        windows.set(key, { start: now, count: 1 });
        return;
      }
      if (w.count >= opts.limit) {
        const retryAfterSec = Math.ceil((w.start + opts.windowMs - now) / 1000);
        const minutes = Math.ceil(retryAfterSec / 60);
        throw new RateLimitError(opts.message ?? `Too many requests, try again in ${minutes} minute${minutes === 1 ? '' : 's'}`, retryAfterSec);
      }
      w.count += 1;
    },
    reset() {
      windows.clear();
    },
  };
}
