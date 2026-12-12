import { setupWorker } from 'msw/browser';
import { buildHandlers } from './handlers';

/** Starts MSW. Unmocked requests (live routes, fonts, map tiles) pass through untouched. */
export async function startMocks(): Promise<void> {
  const worker = setupWorker(...buildHandlers());
  await worker.start({ onUnhandledRequest: 'bypass', quiet: !import.meta.env.DEV });
}
