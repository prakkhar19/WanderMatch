import type { NextFunction, Request, Response } from 'express';
import type { AccountStatus, UserRole } from '@wandermatch/shared';
import { Session, User } from '../models';
import { verifyAccessToken } from '../services/token.service';
import { COOKIES } from '../utils/cookies';
import { AppError, forbidden, unauthorized } from '../utils/http';

const ACTIVITY_TOUCH_MS = 5 * 60 * 1000;

/** Resolves the caller from the access cookie. Shared by HTTP and Socket.IO. */
export async function resolveAuth(accessToken: string | undefined): Promise<Express.AuthContext | null> {
  if (!accessToken) return null;
  const claims = verifyAccessToken(accessToken);
  if (!claims) return null;
  // Both lookups hit primary keys. Checking the session makes logout / suspension take effect immediately.
  const [user, session] = await Promise.all([
    User.findById(claims.sub).select('role status emailVerified lastActiveAt').lean(),
    Session.exists({ _id: claims.sid, user: claims.sub, revokedAt: null }),
  ]);
  if (!user || !session) return null;
  if (!user.lastActiveAt || Date.now() - new Date(user.lastActiveAt).getTime() > ACTIVITY_TOUCH_MS) {
    void User.updateOne({ _id: user._id }, { $set: { lastActiveAt: new Date() } })
      .exec()
      .catch(() => undefined);
  }
  return {
    userId: user._id.toString(),
    sessionId: claims.sid,
    role: user.role as UserRole,
    status: user.status as AccountStatus,
    emailVerified: user.emailVerified,
  };
}

export function accountBlockedError(status: AccountStatus): AppError | null {
  if (status === 'SUSPENDED')
    return new AppError(
      403,
      'ACCOUNT_SUSPENDED',
      'Your account is suspended. Contact support if you believe this is a mistake.',
    );
  if (status === 'BANNED') return new AppError(403, 'ACCOUNT_BANNED', 'This account has been permanently disabled.');
  if (status === 'PENDING_DELETION' || status === 'DELETED')
    return new AppError(403, 'ACCOUNT_DELETED', 'This account is scheduled for deletion.');
  return null;
}

/** Attaches req.auth when a valid session exists; never rejects. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const auth = await resolveAuth(req.cookies?.[COOKIES.access]);
    if (auth && !accountBlockedError(auth.status)) req.auth = auth;
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const auth = await resolveAuth(req.cookies?.[COOKIES.access]);
    if (!auth) return next(unauthorized());
    const blocked = accountBlockedError(auth.status);
    if (blocked) return next(blocked);
    req.auth = auth;
    next();
  } catch (err) {
    next(err);
  }
}

/** Stranger-facing features (matching, chat, invitations) need a verified email. */
export function requireVerified(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth?.emailVerified) {
    return next(forbidden('Please verify your email address to use this feature.', 'EMAIL_NOT_VERIFIED'));
  }
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.auth?.role !== 'ADMIN') return next(forbidden('Administrator access is required.', 'ADMIN_ONLY'));
  next();
}

export const uid = (req: Request): string => {
  if (!req.auth) throw unauthorized();
  return req.auth.userId;
};
