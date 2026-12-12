import type { ErrorCode } from '@resqgrid/contracts';

/** MOCK ONLY: thrown by a mock override to answer with the API's error envelope instead of data. */
export class MockError extends Error {
  constructor(readonly code: ErrorCode, message: string, readonly status: number) {
    super(message);
  }
}
