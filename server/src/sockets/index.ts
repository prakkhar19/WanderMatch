import type { Server as HttpServer } from 'node:http';
import { parse as parseCookie } from 'cookie';
import { Server, type Socket } from 'socket.io';
import { messageSchema, objectId } from '@wandermatch/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { accountBlockedError, resolveAuth } from '../middleware/auth';
import { Match, User } from '../models';
import * as chat from '../services/chat.service';
import { assertChatAccess } from '../services/matching/engine';
import { isBlockedEitherWay } from '../services/user.service';
import { COOKIES } from '../utils/cookies';
import { AppError } from '../utils/http';
import { emitToUser, markOffline, markOnline, matchRoom, setIo, userRoom } from './hub';

type Ack = (response: Record<string, unknown>) => void;
const noop: Ack = () => undefined;
const SEND_LIMIT = 20;
const SEND_WINDOW_MS = 30_000;

function fail(ack: Ack, err: unknown) {
  if (err instanceof AppError) return ack({ ok: false, code: err.code, message: err.message });
  logger.error({ err }, 'Socket handler error');
  ack({ ok: false, code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' });
}

async function partnersOf(userId: string): Promise<string[]> {
  const matches = await Match.find({ 'participants.user': userId, status: 'MUTUALLY_ACCEPTED' })
    .select('participants.user')
    .lean();
  return matches.map((m) => String(m.participants.find((p) => String(p.user) !== userId)!.user));
}

async function broadcastPresence(userId: string, online: boolean) {
  for (const partner of await partnersOf(userId)) emitToUser(partner, 'presence', { userId, online });
}

export function initSockets(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: { origin: env.CLIENT_URL, credentials: true },
    maxHttpBufferSize: 16_384,
    // Browsers always send Origin; refusing foreign origins blocks cross-site WebSocket hijacking.
    allowRequest: (req, cb) => cb(null, !req.headers.origin || req.headers.origin === env.CLIENT_URL),
  });

  // Authentication happens once per connection, from the same HTTP-only cookie the REST API uses.
  io.use(async (socket, next) => {
    try {
      const cookies = parseCookie(socket.handshake.headers.cookie ?? '');
      const auth = await resolveAuth(cookies[COOKIES.access]);
      if (!auth) return next(new Error('UNAUTHENTICATED'));
      if (accountBlockedError(auth.status)) return next(new Error('ACCOUNT_RESTRICTED'));
      if (!auth.emailVerified) return next(new Error('EMAIL_NOT_VERIFIED'));
      socket.data.userId = auth.userId;
      socket.data.sent = [] as number[];
      next();
    } catch (err) {
      logger.error({ err }, 'Socket authentication failed');
      next(new Error('UNAUTHENTICATED'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId = socket.data.userId as string;
    // The identity always comes from the authenticated socket — never from event payloads.
    void socket.join(userRoom(userId));
    markOnline(userId);
    void broadcastPresence(userId, true);

    socket.on('chat:join', async (payload: unknown, ack: Ack = noop) => {
      try {
        const matchId = objectId.parse((payload as { matchId?: unknown })?.matchId);
        const match = await assertChatAccess(matchId, userId, 'read');
        const partner = String(match.participants.find((p: { user: unknown }) => String(p.user) !== userId).user);
        if (await isBlockedEitherWay(userId, partner))
          throw new AppError(403, 'CHAT_BLOCKED', 'This conversation is no longer available.');
        await socket.join(matchRoom(matchId));
        ack({ ok: true });
      } catch (err) {
        fail(ack, err instanceof AppError ? err : new AppError(400, 'INVALID_REQUEST', 'Invalid conversation'));
      }
    });

    socket.on('chat:leave', (payload: unknown) => {
      const parsed = objectId.safeParse((payload as { matchId?: unknown })?.matchId);
      if (parsed.success) void socket.leave(matchRoom(parsed.data));
    });

    socket.on('chat:send', async (payload: unknown, ack: Ack = noop) => {
      try {
        const now = Date.now();
        const sent = (socket.data.sent as number[]).filter((t) => now - t < SEND_WINDOW_MS);
        if (sent.length >= SEND_LIMIT) throw new AppError(429, 'RATE_LIMITED', 'You are sending messages too quickly.');
        sent.push(now);
        socket.data.sent = sent;

        const matchId = objectId.safeParse((payload as { matchId?: unknown })?.matchId);
        const parsed = messageSchema.safeParse(payload);
        if (!matchId.success || !parsed.success)
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            parsed.success ? 'Invalid conversation' : (parsed.error.issues[0]?.message ?? 'Invalid message'),
          );
        // Suspension or a revoked session must stop an already-open socket from sending.
        if (!(await User.exists({ _id: userId, status: 'ACTIVE' }))) {
          fail(ack, new AppError(403, 'ACCOUNT_RESTRICTED', 'Your account cannot send messages.'));
          setTimeout(() => socket.disconnect(true), 50); // after the acknowledgement has been flushed
          return;
        }
        // sendMessage re-checks participation, mutual acceptance and blocks on every message.
        const message = await chat.sendMessage(matchId.data, userId, parsed.data.content);
        ack({ ok: true, message });
      } catch (err) {
        fail(ack, err);
      }
    });

    socket.on('chat:typing', (payload: unknown) => {
      const p = payload as { matchId?: unknown; typing?: unknown };
      const parsed = objectId.safeParse(p?.matchId);
      // Only relayed if this socket was authorised into the room by chat:join.
      if (parsed.success && socket.rooms.has(matchRoom(parsed.data))) {
        socket
          .to(matchRoom(parsed.data))
          .emit('chat:typing', { matchId: parsed.data, userId, typing: Boolean(p.typing) });
      }
    });

    socket.on('chat:read', async (payload: unknown, ack: Ack = noop) => {
      try {
        const matchId = objectId.parse((payload as { matchId?: unknown })?.matchId);
        await chat.markConversationRead(matchId, userId);
        ack({ ok: true });
      } catch (err) {
        fail(ack, err instanceof AppError ? err : new AppError(400, 'INVALID_REQUEST', 'Invalid conversation'));
      }
    });

    socket.on('disconnect', () => {
      if (markOffline(userId)) void broadcastPresence(userId, false);
    });
  });

  setIo(io);
  return io;
}
