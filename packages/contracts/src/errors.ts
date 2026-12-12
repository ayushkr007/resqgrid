import { z } from 'zod';

export const ERROR_CODES = ['VALIDATION', 'AUTH', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'DUPLICATE', 'RATE_LIMIT', 'SERVER'] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  AUTH: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  DUPLICATE: 409,
  RATE_LIMIT: 429,
  SERVER: 500,
};

/** Every API response is one of these two shapes. */
export const ApiError = z.object({
  code: z.enum(ERROR_CODES),
  message: z.string(),
  fields: z.record(z.string(), z.string()).optional(),
  retryAfterSec: z.number().int().optional(),
});
export type ApiErrorBody = z.infer<typeof ApiError>;

export const envelopeOk = <T extends z.ZodType>(data: T) =>
  z.object({ ok: z.literal(true), data, meta: z.object({ ts: z.number() }) });
export const EnvelopeErr = z.object({ ok: z.literal(false), error: ApiError });

export const ok = <T>(data: T) => ({ ok: true as const, data, meta: { ts: Date.now() } });
export const err = (error: ApiErrorBody) => ({ ok: false as const, error });

export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly extra: { fields?: Record<string, string>; retryAfterSec?: number } = {},
  ) {
    super(message);
    this.name = 'AppError';
    this.status = HTTP_STATUS[code];
  }
  toBody(): ApiErrorBody {
    return { code: this.code, message: this.message, ...this.extra };
  }
}

export class ValidationError extends AppError {
  constructor(message: string, fields?: Record<string, string>) { super('VALIDATION', message, { fields }); }
}
export class AuthError extends AppError {
  constructor(message = 'Not logged in or login expired') { super('AUTH', message); }
}
export class ForbiddenError extends AppError {
  constructor(message = 'Not allowed') { super('FORBIDDEN', message); }
}
export class NotFoundError extends AppError {
  constructor(message = 'Not found') { super('NOT_FOUND', message); }
}
export class ConflictError extends AppError {
  constructor(message = 'Conflict') { super('CONFLICT', message); }
}
export class DuplicateError extends AppError {
  constructor(message = 'Duplicate') { super('DUPLICATE', message); }
}
export class RateLimitError extends AppError {
  constructor(message: string, retryAfterSec: number) { super('RATE_LIMIT', message, { retryAfterSec }); }
}
