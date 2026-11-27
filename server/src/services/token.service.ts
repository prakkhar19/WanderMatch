import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { Session } from '../models';
import { ACCESS_TTL_MS, REFRESH_TTL_MS } from '../utils/cookies';
import { randomToken, sha256 } from '../utils/crypto';
import { unauthorized } from '../utils/http';

interface AccessClaims {
  sub: string;
  sid: string;
}
interface RefreshClaims extends AccessClaims {
  jti: string;
}
const ISSUER = 'wandermatch';
/** Window in which the previous refresh token is still honoured (two tabs refreshing at once). */
const ROTATION_GRACE_MS = 20_000;

export function signAccessToken(userId: string, sessionId: string): string {
  return jwt.sign({ sid: sessionId }, env.JWT_ACCESS_SECRET, {
    subject: userId,
    issuer: ISSUER,
    expiresIn: Math.floor(ACCESS_TTL_MS / 1000),
    algorithm: 'HS256',
  });
}

export function verifyAccessToken(token: string): AccessClaims | null {
  try {
    const p = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: ISSUER, algorithms: ['HS256'] }) as jwt.JwtPayload;
    if (typeof p.sub !== 'string' || typeof p.sid !== 'string') return null;
    return { sub: p.sub, sid: p.sid };
  } catch {
    return null;
  }
}

function signRefreshToken(userId: string, sessionId: string, jti: string): string {
  return jwt.sign({ sid: sessionId, jti }, env.JWT_REFRESH_SECRET, {
    subject: userId,
    issuer: ISSUER,
    expiresIn: Math.floor(REFRESH_TTL_MS / 1000),
    algorithm: 'HS256',
  });
}

function verifyRefreshToken(token: string): RefreshClaims | null {
  try {
    const p = jwt.verify(token, env.JWT_REFRESH_SECRET, { issuer: ISSUER, algorithms: ['HS256'] }) as jwt.JwtPayload;
    if (typeof p.sub !== 'string' || typeof p.sid !== 'string' || typeof p.jti !== 'string') return null;
    return { sub: p.sub, sid: p.sid, jti: p.jti };
  } catch {
    return null;
  }
}

export async function createSession(userId: string, meta: { userAgent?: string; ip?: string }) {
  const jti = randomToken(24);
  const session = await Session.create({
    user: userId,
    refreshHash: sha256(jti),
    userAgent: (meta.userAgent ?? '').slice(0, 300),
    ip: meta.ip ?? '',
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });
  const sessionId = session._id.toString();
  return {
    sessionId,
    accessToken: signAccessToken(userId, sessionId),
    refreshToken: signRefreshToken(userId, sessionId, jti),
  };
}

/**
 * Refresh-token rotation with reuse detection. Each refresh swaps the stored
 * hash atomically; presenting an already-rotated token (outside a short grace
 * window) is treated as theft and revokes the whole session.
 */
export async function rotateSession(refreshToken: string | undefined) {
  const claims = refreshToken ? verifyRefreshToken(refreshToken) : null;
  if (!claims) throw unauthorized('Your session has expired. Please sign in again.', 'SESSION_EXPIRED');
  const presented = sha256(claims.jti);
  const nextJti = randomToken(24);

  const rotated = await Session.findOneAndUpdate(
    { _id: claims.sid, user: claims.sub, revokedAt: null, refreshHash: presented, expiresAt: { $gt: new Date() } },
    {
      $set: {
        refreshHash: sha256(nextJti),
        previousHash: presented,
        rotatedAt: new Date(),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    },
    { new: true },
  );
  if (rotated) {
    return {
      userId: claims.sub,
      sessionId: claims.sid,
      accessToken: signAccessToken(claims.sub, claims.sid),
      refreshToken: signRefreshToken(claims.sub, claims.sid, nextJti),
    };
  }

  const session = await Session.findOne({ _id: claims.sid, user: claims.sub }).lean();
  if (
    session &&
    !session.revokedAt &&
    session.previousHash === presented &&
    session.rotatedAt &&
    Date.now() - session.rotatedAt.getTime() < ROTATION_GRACE_MS
  ) {
    // A concurrent request already rotated: hand out a fresh access token, keep the newer refresh token.
    return {
      userId: claims.sub,
      sessionId: claims.sid,
      accessToken: signAccessToken(claims.sub, claims.sid),
      refreshToken: null,
    };
  }
  if (session && !session.revokedAt) {
    await Session.updateOne(
      { _id: claims.sid },
      { $set: { revokedAt: new Date(), revokedReason: 'REFRESH_TOKEN_REUSE' } },
    );
  }
  throw unauthorized('Your session has expired. Please sign in again.', 'SESSION_EXPIRED');
}

export async function revokeSession(sessionId: string, reason = 'LOGOUT') {
  await Session.updateOne(
    { _id: sessionId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } },
  );
}

export async function revokeAllSessions(userId: string, reason: string, exceptSessionId?: string) {
  await Session.updateMany(
    { user: userId, revokedAt: null, ...(exceptSessionId ? { _id: { $ne: exceptSessionId } } : {}) },
    { $set: { revokedAt: new Date(), revokedReason: reason } },
  );
}
