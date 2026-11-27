import { Router } from 'express';
import {
  changePasswordSchema,
  deleteAccountSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  tokenSchema,
} from '@wandermatch/shared';
import * as c from '../controllers/auth.controller';
import { optionalAuth, requireAuth } from '../middleware/auth';
import { authLimiter, emailLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';

const r = Router();
r.get('/csrf', c.csrf);
r.post('/register', authLimiter, validate({ body: registerSchema }), c.register);
r.post('/login', authLimiter, validate({ body: loginSchema }), c.login);
r.post('/logout', optionalAuth, c.logout);
r.post('/refresh', c.refresh);
r.get('/me', requireAuth, c.me);
r.get('/session', optionalAuth, c.session);
r.post('/verify-email', authLimiter, validate({ body: tokenSchema }), c.verifyEmail);
r.post('/resend-verification', emailLimiter, requireAuth, c.resendVerification);
r.post('/forgot-password', emailLimiter, validate({ body: forgotPasswordSchema }), c.forgotPassword);
r.post('/reset-password', authLimiter, validate({ body: resetPasswordSchema }), c.resetPassword);
r.post('/change-password', authLimiter, requireAuth, validate({ body: changePasswordSchema }), c.changePassword);
r.post('/delete-account', authLimiter, requireAuth, validate({ body: deleteAccountSchema }), c.deleteAccount);
export default r;
