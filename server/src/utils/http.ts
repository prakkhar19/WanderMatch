import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { PageMeta } from '@wandermatch/shared';

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly errors?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (message: string, code = 'BAD_REQUEST') => new AppError(400, code, message);
export const unauthorized = (message = 'Please sign in to continue', code = 'UNAUTHENTICATED') =>
  new AppError(401, code, message);
export const forbidden = (message = 'You do not have permission to do that', code = 'FORBIDDEN') =>
  new AppError(403, code, message);
export const notFound = (what = 'Resource') => new AppError(404, 'RESOURCE_NOT_FOUND', `${what} not found`);
export const conflict = (message: string, code = 'CONFLICT') => new AppError(409, code, message);

export function ok<T>(
  res: Response,
  data: T,
  message = 'Request completed successfully',
  status = 200,
  meta?: PageMeta,
) {
  return res.status(status).json({ success: true, data, message, ...(meta ? { meta } : {}) });
}
export const created = <T>(res: Response, data: T, message = 'Created successfully') => ok(res, data, message, 201);

export function pageMeta(page: number, limit: number, total: number): PageMeta {
  return { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
}

/** Typed accessors for data placed on the request by the validate() middleware. */
export const body = <T>(req: Request) => req.valid.body as T;
export const query = <T>(req: Request) => req.valid.query as T;
/** Route params are validated as ObjectIds by the validate() middleware (see validateIds). */
export const param = (req: Request, name: string) => String(req.params[name]);

export const handler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
