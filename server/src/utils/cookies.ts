import type { CookieOptions, Response } from 'express';
import { env } from '../config/env';

export const COOKIES = { access: 'wm_at', refresh: 'wm_rt', csrf: 'wm_csrf' } as const;
export const ACCESS_TTL_MS = 15 * 60 * 1000;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function base(path: string): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE,
    path,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  res.cookie(COOKIES.access, accessToken, { ...base('/'), maxAge: ACCESS_TTL_MS });
  // The refresh token is only ever sent to the auth endpoints.
  res.cookie(COOKIES.refresh, refreshToken, { ...base('/api/auth'), maxAge: REFRESH_TTL_MS });
}
export function setAccessCookie(res: Response, accessToken: string) {
  res.cookie(COOKIES.access, accessToken, { ...base('/'), maxAge: ACCESS_TTL_MS });
}
export function clearAuthCookies(res: Response) {
  res.clearCookie(COOKIES.access, base('/'));
  res.clearCookie(COOKIES.refresh, base('/api/auth'));
}
export function setCsrfCookie(res: Response, secret: string) {
  res.cookie(COOKIES.csrf, secret, { ...base('/'), maxAge: REFRESH_TTL_MS });
}
