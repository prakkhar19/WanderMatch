import bcrypt from 'bcryptjs';
import { parseISODate, type Me, type RegisterInput } from '@wandermatch/shared';
import { isTest } from '../config/env';
import { Token, User } from '../models';
import { accountBlockedError } from '../middleware/auth';
import { randomToken, sha256 } from '../utils/crypto';
import { AppError, badRequest, conflict, notFound, unauthorized } from '../utils/http';
import { clientUrl, emailDeliveryMode, sendEmail, type EmailDelivery } from './email.service';
import { createSession, revokeAllSessions } from './token.service';
import { toMe } from './user.service';

const BCRYPT_COST = isTest ? 4 : 12;
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
/** Compared against when the email is unknown so response time does not reveal which emails exist. */
const DUMMY_HASH = bcrypt.hashSync('wandermatch-dummy-password', BCRYPT_COST);

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_COST);

interface SessionMeta {
  userAgent?: string;
  ip?: string;
}

async function issueToken(userId: string, type: 'EMAIL_VERIFY' | 'PASSWORD_RESET', ttlMs: number): Promise<string> {
  const raw = randomToken(32);
  // Only one live token of each type per user; only its hash is stored.
  await Token.deleteMany({ user: userId, type, usedAt: null });
  await Token.create({ user: userId, type, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + ttlMs) });
  return raw;
}

async function consumeToken(raw: string, type: 'EMAIL_VERIFY' | 'PASSWORD_RESET') {
  const token = await Token.findOneAndUpdate(
    { tokenHash: sha256(raw), type, usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
  );
  if (!token) throw badRequest('This link is invalid or has expired. Please request a new one.', 'TOKEN_INVALID');
  return token;
}

export async function sendVerificationEmail(user: {
  _id: unknown;
  email: string;
  name: string;
}): Promise<EmailDelivery> {
  const raw = await issueToken(String(user._id), 'EMAIL_VERIFY', VERIFY_TTL_MS);
  return sendEmail({
    to: user.email,
    subject: 'Verify your WanderMatch email',
    heading: 'Confirm your email address',
    paragraphs: [
      `Hi ${user.name.split(' ')[0]},`,
      'Welcome to WanderMatch. Confirm your email to unlock Unknown Duo matching and chat. This link is valid for 24 hours.',
    ],
    cta: { label: 'Verify email', url: clientUrl(`/verify-email/${raw}`) },
  });
}

export async function register(input: RegisterInput, meta: SessionMeta) {
  if (await User.exists({ email: input.email })) {
    throw conflict('An account with this email already exists. Try signing in instead.', 'EMAIL_TAKEN');
  }
  let user;
  try {
    user = await User.create({
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      dateOfBirth: parseISODate(input.dateOfBirth),
      termsAcceptedAt: new Date(),
      // role, status and emailVerified are never taken from the client.
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000)
      throw conflict('An account with this email already exists. Try signing in instead.', 'EMAIL_TAKEN');
    throw err;
  }
  let emailDelivery: EmailDelivery | 'failed';
  try {
    emailDelivery = await sendVerificationEmail(user);
  } catch {
    emailDelivery = 'failed';
  }
  const session = await createSession(user._id.toString(), meta);
  return { me: toMe(user.toObject()), session, emailDelivery };
}

export async function login(email: string, password: string, meta: SessionMeta) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) throw unauthorized('Incorrect email or password.', 'INVALID_CREDENTIALS');
  const blocked = accountBlockedError(user.status);
  if (blocked) throw blocked;
  const session = await createSession(user._id.toString(), meta);
  user.lastActiveAt = new Date();
  await user.save();
  return { me: toMe(user.toObject()), session };
}

export async function verifyEmail(raw: string): Promise<void> {
  const token = await consumeToken(raw, 'EMAIL_VERIFY');
  await User.updateOne({ _id: token.user }, { $set: { emailVerified: true } });
}

export async function resendVerification(userId: string): Promise<EmailDelivery> {
  const user = await User.findById(userId).select('email name emailVerified').lean();
  if (!user) throw notFound('Account');
  if (user.emailVerified) throw badRequest('Your email is already verified.', 'ALREADY_VERIFIED');
  return sendVerificationEmail(user);
}

/** Always resolves the same way so the endpoint cannot be used to discover accounts. */
export async function forgotPassword(email: string): Promise<EmailDelivery> {
  const user = await User.findOne({ email }).select('email name status').lean();
  if (user && user.status === 'ACTIVE') {
    const raw = await issueToken(String(user._id), 'PASSWORD_RESET', RESET_TTL_MS);
    await sendEmail({
      to: user.email,
      subject: 'Reset your WanderMatch password',
      heading: 'Reset your password',
      paragraphs: [
        `Hi ${user.name.split(' ')[0]},`,
        'We received a request to reset your password. This link is valid for one hour. If you did not ask for it, you can ignore this email.',
      ],
      cta: { label: 'Choose a new password', url: clientUrl(`/reset-password/${raw}`) },
    });
  }
  return emailDeliveryMode();
}

export async function resetPassword(raw: string, password: string): Promise<void> {
  const token = await consumeToken(raw, 'PASSWORD_RESET');
  await User.updateOne({ _id: token.user }, { $set: { passwordHash: await hashPassword(password) } });
  await revokeAllSessions(String(token.user), 'PASSWORD_RESET');
}

export async function verifyPassword(userId: string, password: string): Promise<void> {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw notFound('Account');
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError(400, 'INVALID_PASSWORD', 'That password is not correct.');
  }
}

export async function changePassword(userId: string, sessionId: string, current: string, next: string): Promise<void> {
  await verifyPassword(userId, current);
  if (current === next) throw badRequest('Choose a password you have not just used.', 'PASSWORD_UNCHANGED');
  await User.updateOne({ _id: userId }, { $set: { passwordHash: await hashPassword(next) } });
  // Every other device is signed out; the current one stays.
  await revokeAllSessions(userId, 'PASSWORD_CHANGED', sessionId);
}

export type { Me };
