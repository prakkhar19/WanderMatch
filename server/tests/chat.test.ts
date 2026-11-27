import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Message, User } from '../src/models';
import { initSockets } from '../src/sockets';
import { setIo } from '../src/sockets/hub';
import { app, createUser, requestBody, uniquePlace, type Client } from './helpers/api';
import { mutualMatch } from './helpers/match';

let server: http.Server;
let url: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  server = http.createServer(app);
  initSockets(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  sockets.forEach((s) => s.disconnect());
  setIo(null);
  await new Promise((resolve) => server.close(resolve));
});

function open(user: Client | null, extra: Record<string, string> = {}): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect(url, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: { ...(user ? { cookie: user.cookie } : {}), ...extra },
    });
    sockets.push(socket);
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (err) => reject(err));
  });
}
const emit = (socket: Socket, event: string, payload: unknown) =>
  socket.timeout(4000).emitWithAck(event, payload) as Promise<{
    ok: boolean;
    code?: string;
    message?: { id: string; content: string };
  }>;
const next = <T>(socket: Socket, event: string) => new Promise<T>((resolve) => socket.once(event, resolve));

describe('REST chat', () => {
  it('persists messages with sender, timestamps, unread counts and read receipts', async () => {
    const { a, b, matchId } = await mutualMatch();
    const sent = await a.post(`/api/chat/${matchId}/messages`, { content: '  Hello Zoya!  ' });
    expect(sent.status).toBe(201);
    expect(sent.body.data).toMatchObject({ matchId, senderId: a.id, content: 'Hello Zoya!', readAt: null });
    await a.post(`/api/chat/${matchId}/messages`, { content: 'When do you land?' });

    const convo = (await b.get('/api/chat/conversations')).body.data;
    expect(convo).toHaveLength(1);
    expect(convo[0]).toMatchObject({ matchId, unreadCount: 2, active: true });
    expect(convo[0].partner.name).toBe('Kabir Singh');
    expect(convo[0].lastMessage.content).toBe('When do you land?');
    expect((await a.get('/api/chat/conversations')).body.data[0].unreadCount).toBe(0);
    // One refreshed notification per conversation rather than one per message.
    const notes = (await b.get('/api/notifications?unread=true')).body.data.filter(
      (n: { type: string }) => n.type === 'NEW_MESSAGE',
    );
    expect(notes).toHaveLength(1);
    expect(notes[0].body).toBe('When do you land?');
    expect((await b.get('/api/profiles/me/dashboard')).body.data.counts.unreadMessages).toBe(2);

    expect((await b.post(`/api/chat/${matchId}/read`)).body.data.updated).toBe(2);
    expect((await b.get('/api/chat/conversations')).body.data[0].unreadCount).toBe(0);
    const history = (await a.get(`/api/chat/${matchId}/messages`)).body.data;
    expect(history.messages.map((m: { content: string }) => m.content)).toEqual(['Hello Zoya!', 'When do you land?']);
    expect(history.messages.every((m: { readAt: string | null }) => m.readAt !== null)).toBe(true);
    expect(
      (await b.get('/api/notifications?unread=true')).body.data.filter(
        (n: { type: string }) => n.type === 'NEW_MESSAGE',
      ),
    ).toHaveLength(0);
    expect(await Message.countDocuments({ match: matchId })).toBe(2);
  });

  it('paginates history from newest to oldest', async () => {
    const { a, matchId } = await mutualMatch();
    for (let i = 1; i <= 7; i += 1) await a.post(`/api/chat/${matchId}/messages`, { content: `message ${i}` });
    const first = (await a.get(`/api/chat/${matchId}/messages?limit=3`)).body.data;
    expect(first.messages.map((m: { content: string }) => m.content)).toEqual(['message 5', 'message 6', 'message 7']);
    expect(first.hasMore).toBe(true);
    const second = (await a.get(`/api/chat/${matchId}/messages?limit=3&before=${first.nextBefore}`)).body.data;
    expect(second.messages.map((m: { content: string }) => m.content)).toEqual(['message 2', 'message 3', 'message 4']);
    const last = (await a.get(`/api/chat/${matchId}/messages?limit=3&before=${second.nextBefore}`)).body.data;
    expect(last.messages.map((m: { content: string }) => m.content)).toEqual(['message 1']);
    expect(last.hasMore).toBe(false);
  });

  it('validates message payloads', async () => {
    const { a, matchId } = await mutualMatch();
    expect((await a.post(`/api/chat/${matchId}/messages`, { content: '   ' })).status).toBe(400);
    expect((await a.post(`/api/chat/${matchId}/messages`, { content: 'x'.repeat(2001) })).status).toBe(400);
    expect((await a.post(`/api/chat/${matchId}/messages`, {})).status).toBe(400);
    expect((await a.post('/api/chat/not-an-id/messages', { content: 'hi' })).status).toBe(400);
  });

  it('refuses non-participants even when they supply a valid match id', async () => {
    const { matchId } = await mutualMatch();
    const outsider = await createUser();
    expect((await outsider.get(`/api/chat/${matchId}/messages`)).status).toBe(404);
    expect((await outsider.post(`/api/chat/${matchId}/messages`, { content: 'let me in' })).status).toBe(404);
    expect((await outsider.post(`/api/chat/${matchId}/read`)).status).toBe(404);
    expect(await Message.countDocuments({ match: matchId })).toBe(0);
  });

  it('stops all communication once either person blocks the other', async () => {
    const { a, b, matchId } = await mutualMatch();
    await a.post(`/api/chat/${matchId}/messages`, { content: 'hi' });
    expect((await b.post(`/api/users/${a.id}/block`)).status).toBe(200);
    for (const u of [a, b]) {
      const res = await u.post(`/api/chat/${matchId}/messages`, { content: 'are you there?' });
      expect(res.status).toBe(403);
      expect((await u.get(`/api/chat/${matchId}/messages`)).status).toBe(403);
      expect((await u.get('/api/chat/conversations')).body.data).toEqual([]);
      expect((await u.get('/api/matches')).body.data).toEqual([]);
    }
    expect(await Message.countDocuments({ match: matchId })).toBe(1);
    // The blocked person is not told about the block, and cannot find the blocker's profile.
    expect(
      (await a.get('/api/notifications')).body.data.every(
        (n: { title: string; body: string }) => !/block/i.test(n.title + n.body),
      ),
    ).toBe(true);
    expect((await a.get(`/api/users/${b.id}`)).status).toBe(404);
    expect((await b.get('/api/users/me/blocked')).body.data.map((u: { id: string }) => u.id)).toEqual([a.id]);
  });

  it('keeps a completed match readable but closed for new messages', async () => {
    const { a, b, matchId } = await mutualMatch();
    await a.post(`/api/chat/${matchId}/messages`, { content: 'great trip' });
    expect((await b.post(`/api/matches/${matchId}/complete`)).body.data.status).toBe('COMPLETED');
    expect((await a.get(`/api/chat/${matchId}/messages`)).status).toBe(200);
    expect((await a.post(`/api/chat/${matchId}/messages`, { content: 'one more' })).status).toBe(403);
  });
});

describe('Socket.IO', () => {
  it('rejects connections without a valid session cookie', async () => {
    await expect(open(null)).rejects.toThrow('UNAUTHENTICATED');
    await expect(open(null, { cookie: 'wm_at=forged.token.value' })).rejects.toThrow('UNAUTHENTICATED');
  });

  it('rejects unverified accounts and cross-site origins', async () => {
    const unverified = await createUser({ verified: false });
    await expect(open(unverified)).rejects.toThrow('EMAIL_NOT_VERIFIED');
    const user = await createUser();
    await expect(open(user, { origin: 'https://evil.example' })).rejects.toThrow();
  });

  it('delivers messages in real time, with typing and read events, and persists them', async () => {
    const { a, b, matchId } = await mutualMatch();
    const [sa, sb] = await Promise.all([open(a), open(b)]);
    expect((await emit(sa, 'chat:join', { matchId })).ok).toBe(true);
    expect((await emit(sb, 'chat:join', { matchId })).ok).toBe(true);

    const typing = next<{ userId: string; typing: boolean }>(sb, 'chat:typing');
    sa.emit('chat:typing', { matchId, typing: true });
    expect(await typing).toMatchObject({ matchId, userId: a.id, typing: true });

    const incoming = next<{ content: string; senderId: string }>(sb, 'chat:message');
    const notification = next<{ type: string }>(sb, 'notification:new');
    const ack = await emit(sa, 'chat:send', { matchId, content: 'Live hello', senderId: b.id });
    expect(ack.ok).toBe(true);
    // The sender is always the authenticated socket — a forged senderId in the payload is ignored.
    expect(await incoming).toMatchObject({ content: 'Live hello', senderId: a.id });
    expect(await notification).toMatchObject({ type: 'NEW_MESSAGE' });

    const read = next<{ readerId: string }>(sa, 'chat:read');
    expect((await emit(sb, 'chat:read', { matchId })).ok).toBe(true);
    expect(await read).toMatchObject({ matchId, readerId: b.id });

    const stored = await Message.find({ match: matchId });
    expect(stored).toHaveLength(1);
    expect(String(stored[0]!.sender)).toBe(a.id);
    expect(stored[0]!.readAt).not.toBeNull();
    expect((await b.get(`/api/chat/${matchId}/messages`)).body.data.messages[0].content).toBe('Live hello');
  });

  it('reports presence to the partner of a mutual match', async () => {
    const { a, b, matchId } = await mutualMatch();
    const sa = await open(a);
    const online = next<{ userId: string; online: boolean }>(sa, 'presence');
    const sb = await open(b);
    expect(await online).toEqual({ userId: b.id, online: true });
    expect((await a.get('/api/chat/conversations')).body.data[0]).toMatchObject({ matchId, partnerOnline: true });
    const offline = next<{ userId: string; online: boolean }>(sa, 'presence');
    sb.disconnect();
    expect(await offline).toEqual({ userId: b.id, online: false });
  });

  it('will not let anyone join or post to a room before mutual acceptance or as an outsider', async () => {
    const place = uniquePlace();
    const a = await createUser();
    const b = await createUser();
    await a.post('/api/matching/requests', requestBody(place));
    const matchId = (await b.post('/api/matching/requests', requestBody(place))).body.data.match.id;
    await a.post(`/api/matches/${matchId}/decision`, { decision: 'ACCEPT' }); // only one acceptance

    const sa = await open(a);
    expect(await emit(sa, 'chat:join', { matchId })).toMatchObject({ ok: false, code: 'CHAT_LOCKED' });
    expect(await emit(sa, 'chat:send', { matchId, content: 'early bird' })).toMatchObject({
      ok: false,
      code: 'CHAT_LOCKED',
    });

    const mutual = await mutualMatch();
    const outsider = await open(await createUser());
    expect(await emit(outsider, 'chat:join', { matchId: mutual.matchId })).toMatchObject({
      ok: false,
      code: 'RESOURCE_NOT_FOUND',
    });
    expect(await emit(outsider, 'chat:send', { matchId: mutual.matchId, content: 'intruder' })).toMatchObject({
      ok: false,
      code: 'RESOURCE_NOT_FOUND',
    });
    // Typing events from a socket that never joined are dropped silently.
    const insider = await open(mutual.a);
    await emit(insider, 'chat:join', { matchId: mutual.matchId });
    let leaked = false;
    insider.on('chat:typing', () => {
      leaked = true;
    });
    outsider.emit('chat:typing', { matchId: mutual.matchId, typing: true });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(leaked).toBe(false);
    expect(await emit(outsider, 'chat:join', { matchId: 'garbage' })).toMatchObject({ ok: false });
    expect(await Message.countDocuments({ match: { $in: [matchId, mutual.matchId] } })).toBe(0);
  });

  it('closes the room immediately when the match ends, and re-checks access on every message', async () => {
    const { a, b, matchId } = await mutualMatch();
    const [sa, sb] = await Promise.all([open(a), open(b)]);
    await emit(sa, 'chat:join', { matchId });
    await emit(sb, 'chat:join', { matchId });
    const closed = next<{ matchId: string; reason: string }>(sa, 'chat:closed');
    await b.post(`/api/matches/${matchId}/unmatch`);
    expect(await closed).toEqual({ matchId, reason: 'UNMATCHED' });
    // The socket is still connected, but sending is refused because the match is no longer mutual.
    expect(await emit(sa, 'chat:send', { matchId, content: 'wait!' })).toMatchObject({
      ok: false,
      code: 'CHAT_LOCKED',
    });
    expect(await Message.countDocuments({ match: matchId })).toBe(0);
  });

  it('stops a suspended user’s open socket from sending', async () => {
    const { a, matchId } = await mutualMatch();
    const sa = await open(a);
    await emit(sa, 'chat:join', { matchId });
    await User.updateOne({ _id: a.id }, { $set: { status: 'SUSPENDED' } });
    expect(await emit(sa, 'chat:send', { matchId, content: 'still here' })).toMatchObject({
      ok: false,
      code: 'ACCOUNT_RESTRICTED',
    });
    expect(await Message.countDocuments({ match: matchId })).toBe(0);
  });

  it('validates and rate-limits socket messages', async () => {
    const { a, matchId } = await mutualMatch();
    const sa = await open(a);
    await emit(sa, 'chat:join', { matchId });
    expect(await emit(sa, 'chat:send', { matchId, content: '' })).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR',
    });
    expect(await emit(sa, 'chat:send', { matchId, content: 'y'.repeat(2001) })).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR',
    });
    const burst = await Promise.all(
      Array.from({ length: 25 }, (_, i) => emit(sa, 'chat:send', { matchId, content: `burst ${i}` })),
    );
    expect(burst.filter((r) => r.ok).length).toBe(18); // 20 per 30 s, two were used above
    expect(burst.filter((r) => r.code === 'RATE_LIMITED').length).toBe(7);
  });
});
