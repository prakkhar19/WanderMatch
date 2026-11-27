import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../utils/http';

const OBJECT_ID = /^[a-f0-9]{24}$/i;

function issues(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  return error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message }));
}

/**
 * Validates request input with Zod. Parsed values (with defaults applied and
 * unknown keys stripped) are exposed on req.valid — handlers never read the raw
 * req.body / req.query. Every route parameter must be a Mongo ObjectId unless
 * listed in `rawParams`.
 */
export function validate(schemas: { body?: ZodType; query?: ZodType; rawParams?: string[] } = {}) {
  return (req: Request, _res: Response, next: NextFunction) => {
    req.valid = req.valid ?? {};
    for (const [name, value] of Object.entries(req.params)) {
      if (schemas.rawParams?.includes(name)) continue;
      if (typeof value !== 'string' || !OBJECT_ID.test(value)) {
        return next(new AppError(400, 'INVALID_ID', `Invalid ${name}`));
      }
    }
    if (schemas.body) {
      const result = schemas.body.safeParse(req.body ?? {});
      if (!result.success)
        return next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            result.error.issues[0]?.message ?? 'Invalid request',
            issues(result.error),
          ),
        );
      req.valid.body = result.data;
    }
    if (schemas.query) {
      const result = schemas.query.safeParse(req.query ?? {});
      if (!result.success)
        return next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            result.error.issues[0]?.message ?? 'Invalid query',
            issues(result.error),
          ),
        );
      req.valid.query = result.data;
    }
    next();
  };
}

/** Rejects payload keys that could be interpreted as MongoDB operators or paths. */
function hasUnsafeKey(value: unknown, depth = 0): boolean {
  if (depth > 8) return true;
  if (Array.isArray(value)) return value.some((v) => hasUnsafeKey(v, depth + 1));
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (
        key.startsWith('$') ||
        key.includes('.') ||
        key === '__proto__' ||
        key === 'constructor' ||
        key === 'prototype'
      )
        return true;
      if (hasUnsafeKey(child, depth + 1)) return true;
    }
  }
  return false;
}

export function sanitizeInput(req: Request, _res: Response, next: NextFunction) {
  req.valid = {};
  if (hasUnsafeKey(req.body) || hasUnsafeKey(req.query)) {
    return next(
      new AppError(400, 'UNSAFE_INPUT', 'The request contains characters that are not allowed in field names'),
    );
  }
  next();
}
