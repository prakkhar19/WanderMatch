import rateLimit from 'express-rate-limit';
import { env, isTest } from '../config/env';

const relaxed = isTest || env.E2E_MODE;

function limiter(windowMs: number, limit: number, message: string) {
  return rateLimit({
    windowMs,
    limit: relaxed ? 100_000 : limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ success: false, message, code: 'RATE_LIMITED' });
    },
  });
}

/** Whole API: generous ceiling against abuse. */
export const apiLimiter = limiter(60_000, 300, 'Too many requests. Please slow down and try again shortly.');
/** Credential endpoints: strict, to slow down guessing and enumeration. */
export const authLimiter = limiter(15 * 60_000, 20, 'Too many attempts. Please wait a few minutes and try again.');
/** Email-sending endpoints. */
export const emailLimiter = limiter(60 * 60_000, 8, 'Too many email requests. Please try again later.');
/** Writes that fan out to other people (reports, invites, match requests, contact form). */
export const sensitiveLimiter = limiter(60 * 60_000, 40, 'You are doing that too often. Please try again later.');
export const messageLimiter = limiter(60_000, 40, 'You are sending messages too quickly.');
