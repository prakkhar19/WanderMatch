import type { NextFunction, Request, Response } from 'express';
import { CSRF_HEADER } from '@wandermatch/shared';
import { env } from '../config/env';
import { COOKIES, setCsrfCookie } from '../utils/cookies';
import { hmac, randomToken, safeEqual } from '../utils/crypto';
import { AppError } from '../utils/http';

/**
 * Signed double-submit CSRF protection.
 *
 *  - An HTTP-only cookie holds a random per-browser secret.
 *  - GET /api/auth/csrf returns a token = nonce + HMAC(nonce | secret, serverKey).
 *    The SPA keeps it in memory and echoes it in the X-CSRF-Token header.
 *  - A cross-site attacker can neither read the response body (CORS) nor the
 *    cookie, so cannot forge a matching header.
 */
const sign = (nonce: string, secret: string) => hmac(`${nonce}|${secret}`, env.JWT_ACCESS_SECRET);

export function issueCsrfToken(req: Request, res: Response): string {
  let secret = req.cookies?.[COOKIES.csrf] as string | undefined;
  if (!secret || secret.length < 20) {
    secret = randomToken(24);
    setCsrfCookie(res, secret);
  }
  const nonce = randomToken(16);
  return `${nonce}.${sign(nonce, secret)}`;
}

export function verifyCsrfToken(token: unknown, secret: unknown): boolean {
  if (typeof token !== 'string' || typeof secret !== 'string' || !secret) return false;
  const [nonce, signature] = token.split('.');
  if (!nonce || !signature) return false;
  return safeEqual(signature, sign(nonce, secret));
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (SAFE.has(req.method)) return next();
  if (!verifyCsrfToken(req.get(CSRF_HEADER), req.cookies?.[COOKIES.csrf])) {
    return next(
      new AppError(
        403,
        'CSRF_INVALID',
        'Your session security token is missing or invalid. Refresh the page and try again.',
      ),
    );
  }
  next();
}
