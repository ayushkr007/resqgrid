import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { AppError, err, NotFoundError } from '@resqgrid/contracts';

/** Unknown routes get the same envelope as everything else. */
export function notFound(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`No route ${req.method} ${req.path}`));
}

/** Maps every error to the contract envelope. Internal details are logged, never returned. */
export function errorHandler(log: Logger) {
  return (e: unknown, req: Request, res: Response, _next: NextFunction): void => {
    if (e instanceof AppError) {
      if (e.extra.retryAfterSec !== undefined) res.setHeader('Retry-After', String(e.extra.retryAfterSec));
      res.status(e.status).json(err(e.toBody()));
      return;
    }

    // body-parser errors: malformed JSON or oversized body
    const status = (e as { status?: number; type?: string }).status;
    const type = (e as { type?: string }).type;
    if (type === 'entity.parse.failed') {
      res.status(400).json(err({ code: 'VALIDATION', message: 'Request body is not valid JSON' }));
      return;
    }
    if (type === 'entity.too.large' || status === 413) {
      res.status(413).json(err({ code: 'VALIDATION', message: 'Request body is too large' }));
      return;
    }

    log.error({ err: e, method: req.method, path: req.path }, 'Unhandled error');
    res.status(500).json(err({ code: 'SERVER', message: 'Something went wrong on the server' }));
  };
}
