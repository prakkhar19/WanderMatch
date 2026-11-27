import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { SplitError } from '@wandermatch/shared';
import { logger } from '../config/logger';
import { AppError } from '../utils/http';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction) {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `No API route matches ${req.method} ${req.path}`));
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Something went wrong on our side. Please try again.';
  let errors: { path: string; message: string }[] | undefined;

  const e = err as { type?: string; code?: unknown; name?: string; status?: number };
  if (err instanceof AppError) {
    ({ status, code, message, errors } = err);
  } else if (err instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = err.issues[0]?.message ?? 'Invalid request';
    errors = err.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message }));
  } else if (err instanceof SplitError) {
    status = 400;
    code = 'INVALID_SPLIT';
    message = err.message;
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    code = 'INVALID_ID';
    message = 'Invalid identifier';
  } else if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'The submitted data is not valid';
  } else if (e?.code === 11000) {
    status = 409;
    code = 'DUPLICATE';
    message = 'That already exists';
  } else if (e?.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'The request body is not valid JSON';
  } else if (e?.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'The request is too large';
  } else if (e?.name === 'MulterError') {
    status = 400;
    code = 'UPLOAD_INVALID';
    message =
      e.code === 'LIMIT_FILE_SIZE' ? 'That image is too large (maximum 2 MB)' : 'The upload could not be processed';
  }

  if (status >= 500) logger.error({ err, path: req.path, method: req.method }, 'Unhandled error');
  // Stack traces and database details are logged, never sent to the client.
  res.status(status).json({ success: false, message, code, ...(errors ? { errors } : {}) });
}
