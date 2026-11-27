import type { Request, Response } from 'express';
import type { LoginInput, RegisterInput } from '@wandermatch/shared';
import { issueCsrfToken } from '../middleware/csrf';
import { uid } from '../middleware/auth';
import * as accountService from '../services/account.service';
import * as authService from '../services/auth.service';
import { emailDeliveryMode } from '../services/email.service';
import { revokeSession, rotateSession } from '../services/token.service';
import { getMe } from '../services/user.service';
import { COOKIES, clearAuthCookies, setAccessCookie, setAuthCookies } from '../utils/cookies';
import { body, created, handler, ok } from '../utils/http';

const meta = (req: Request) => ({ userAgent: req.get('user-agent') ?? '', ip: req.ip ?? '' });

export const csrf = (req: Request, res: Response) =>
  ok(res, { csrfToken: issueCsrfToken(req, res) }, 'CSRF token issued');

export const register = handler(async (req, res) => {
  const { me, session, emailDelivery } = await authService.register(body<RegisterInput>(req), meta(req));
  setAuthCookies(res, session.accessToken, session.refreshToken);
  const message =
    emailDelivery === 'smtp'
      ? 'Account created. We sent a verification link to your email.'
      : emailDelivery === 'dev-outbox'
        ? 'Account created. Email is not configured in this environment — open the development mailbox to find your verification link.'
        : 'Account created, but the verification email could not be sent. You can request a new one from your dashboard.';
  created(res, { user: me, emailDelivery }, message);
});

export const login = handler(async (req, res) => {
  const input = body<LoginInput>(req);
  const { me, session } = await authService.login(input.email, input.password, meta(req));
  setAuthCookies(res, session.accessToken, session.refreshToken);
  ok(res, { user: me }, 'Signed in');
});

export const logout = handler(async (req, res) => {
  if (req.auth) await revokeSession(req.auth.sessionId);
  clearAuthCookies(res);
  ok(res, null, 'Signed out');
});

export const refresh = handler(async (req, res) => {
  try {
    const result = await rotateSession(req.cookies?.[COOKIES.refresh]);
    if (result.refreshToken) setAuthCookies(res, result.accessToken, result.refreshToken);
    else setAccessCookie(res, result.accessToken);
    ok(res, null, 'Session refreshed');
  } catch (err) {
    clearAuthCookies(res);
    throw err;
  }
});

export const me = handler(async (req, res) =>
  ok(res, { user: await getMe(uid(req)), emailDelivery: emailDeliveryMode() }),
);

/**
 * Session probe for the SPA. Always 200: guests get `user: null` instead of a 401,
 * and `canRefresh` says whether a refresh cookie exists so the client only
 * attempts a silent refresh when it can succeed.
 */
export const session = handler(async (req, res) =>
  ok(res, {
    user: req.auth ? await getMe(req.auth.userId) : null,
    emailDelivery: emailDeliveryMode(),
    canRefresh: Boolean(req.cookies?.[COOKIES.refresh]),
  }),
);

export const verifyEmail = handler(async (req, res) => {
  await authService.verifyEmail(body<{ token: string }>(req).token);
  ok(res, null, 'Email verified. Unknown Duo and chat are now unlocked.');
});

export const resendVerification = handler(async (req, res) => {
  const emailDelivery = await authService.resendVerification(uid(req));
  ok(
    res,
    { emailDelivery },
    emailDelivery === 'smtp'
      ? 'Verification email sent.'
      : emailDelivery === 'dev-outbox'
        ? 'Email is not configured here — the link is in the development mailbox.'
        : 'Email delivery is not configured, so no email was sent.',
  );
});

export const forgotPassword = handler(async (req, res) => {
  const emailDelivery = await authService.forgotPassword(body<{ email: string }>(req).email);
  ok(res, { emailDelivery }, 'If an account exists for that email, a reset link is on its way.');
});

export const resetPassword = handler(async (req, res) => {
  const input = body<{ token: string; password: string }>(req);
  await authService.resetPassword(input.token, input.password);
  clearAuthCookies(res);
  ok(res, null, 'Password updated. Please sign in with your new password.');
});

export const changePassword = handler(async (req, res) => {
  const input = body<{ currentPassword: string; newPassword: string }>(req);
  await authService.changePassword(uid(req), req.auth!.sessionId, input.currentPassword, input.newPassword);
  ok(res, null, 'Password changed. Other devices have been signed out.');
});

export const deleteAccount = handler(async (req, res) => {
  const input = body<{ password: string; reason?: string }>(req);
  await accountService.requestAccountDeletion(uid(req), input.password, input.reason);
  clearAuthCookies(res);
  ok(
    res,
    { graceDays: accountService.DELETION_GRACE_DAYS },
    `Your account has been deactivated and will be permanently anonymised after ${accountService.DELETION_GRACE_DAYS} days.`,
  );
});
