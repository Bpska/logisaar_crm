import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { RequestContext } from '../context/request-context';

export const REQUEST_ID_HEADER = 'x-request-id';
const VALID_ID = /^[A-Za-z0-9._:-]{1,128}$/;

declare module 'express' {
  interface Request {
    id?: string;
  }
}

/**
 * Assigns every request an id (reuses a sane inbound `X-Request-Id`), echoes it
 * in the response header and opens the AsyncLocalStorage request context.
 * Registered with `app.use()` before anything else (see bootstrap.ts).
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const inbound = req.headers[REQUEST_ID_HEADER];
  const id = typeof inbound === 'string' && VALID_ID.test(inbound) ? inbound : randomUUID();
  req.id = id;
  res.setHeader(REQUEST_ID_HEADER, id);
  RequestContext.run(
    { requestId: id, ip: req.ip, userAgent: req.headers['user-agent'] },
    () => next(),
  );
}
