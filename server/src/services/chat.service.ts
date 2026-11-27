import mongoose from 'mongoose';
import type { ConversationDTO, MessageDTO } from '@wandermatch/shared';
import { Match, MatchRequest, Message, Notification, User } from '../models';
import { emitToMatch, emitToUser, isOnline } from '../sockets/hub';
import { forbidden } from '../utils/http';
import { assertChatAccess } from './matching/engine';
import { markLinkRead, notify, toNotificationDTO } from './notification.service';
import { PUBLIC_USER_FIELDS, blockedUserIds, isBlockedEitherWay, toPublicUser } from './user.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lean = any;
const oid = (id: string) => new mongoose.Types.ObjectId(id);

export const toMessageDTO = (m: Lean): MessageDTO => ({
  id: String(m._id),
  matchId: String(m.match),
  senderId: String(m.sender),
  content: m.content,
  createdAt: new Date(m.createdAt).toISOString(),
  readAt: m.readAt ? new Date(m.readAt).toISOString() : null,
});

const partnerOf = (match: Lean, userId: string) =>
  String(match.participants.find((p: Lean) => String(p.user) !== userId).user);

/** Conversations exist only for matches that reached mutual acceptance. */
export async function listConversations(userId: string): Promise<ConversationDTO[]> {
  const blocked = await blockedUserIds(userId);
  const matches = await Match.find({
    $and: [
      { 'participants.user': oid(userId) },
      ...(blocked.length ? [{ 'participants.user': { $nin: blocked.map(oid) } }] : []),
    ],
    status: { $in: ['MUTUALLY_ACCEPTED', 'COMPLETED'] },
  })
    .sort({ lastMessageAt: -1, updatedAt: -1 })
    .limit(100)
    .lean();
  if (!matches.length) return [];
  const ids = matches.map((m) => m._id);
  const partnerIds = matches.map((m) => partnerOf(m, userId));
  const [users, requests, last, unread] = await Promise.all([
    User.find({ _id: { $in: partnerIds } })
      .select(PUBLIC_USER_FIELDS)
      .lean(),
    MatchRequest.find({ _id: { $in: matches.flatMap((m) => m.participants.map((p: Lean) => p.request)) } })
      .select('destination')
      .lean(),
    Message.aggregate([
      { $match: { match: { $in: ids } } },
      { $sort: { _id: -1 } },
      { $group: { _id: '$match', doc: { $first: '$$ROOT' } } },
    ]),
    Message.aggregate([
      { $match: { match: { $in: ids }, sender: { $ne: oid(userId) }, readAt: null } },
      { $group: { _id: '$match', n: { $sum: 1 } } },
    ]),
  ]);
  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const destMap = new Map(requests.map((r) => [String(r._id), r.destination]));
  const lastMap = new Map(last.map((l) => [String(l._id), l.doc]));
  const unreadMap = new Map(unread.map((u) => [String(u._id), u.n as number]));
  return matches.map((m) => {
    const partnerId = partnerOf(m, userId);
    const lastMessage = lastMap.get(String(m._id));
    return {
      matchId: String(m._id),
      partner: toPublicUser(userMap.get(partnerId), 'full'),
      destination: destMap.get(String(m.participants[0]?.request)) ?? '',
      lastMessage: lastMessage ? toMessageDTO(lastMessage) : null,
      unreadCount: unreadMap.get(String(m._id)) ?? 0,
      active: m.status === 'MUTUALLY_ACCEPTED',
      partnerOnline: m.status === 'MUTUALLY_ACCEPTED' && isOnline(partnerId),
    };
  });
}

export async function getHistory(matchId: string, userId: string, before: string | undefined, limit: number) {
  await assertChatAccess(matchId, userId, 'read');
  const rows = await Message.find({ match: matchId, ...(before ? { _id: { $lt: before } } : {}) })
    .sort({ _id: -1 })
    .limit(limit + 1)
    .lean();
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit).reverse();
  return { messages: page.map(toMessageDTO), hasMore, nextBefore: hasMore && page[0] ? String(page[0]._id) : null };
}

/**
 * The only way a message is created (REST and Socket.IO both call this).
 * Authorisation is re-checked on every message: participant, match still
 * MUTUALLY_ACCEPTED, and no block in either direction.
 */
export async function sendMessage(matchId: string, userId: string, content: string): Promise<MessageDTO> {
  const match = await assertChatAccess(matchId, userId, 'write');
  const partnerId = partnerOf(match, userId);
  if (await isBlockedEitherWay(userId, partnerId))
    throw forbidden('You can no longer message this traveller.', 'CHAT_BLOCKED');

  const message = await Message.create({ match: matchId, sender: userId, content });
  await Match.updateOne({ _id: matchId }, { $set: { lastMessageAt: message.createdAt } }, { timestamps: false });
  const dto = toMessageDTO(message.toObject());
  // Room members get the live message; the partner's other devices get a nudge to refresh lists.
  emitToMatch(matchId, 'chat:message', dto);
  emitToUser(partnerId, 'chat:activity', { matchId });

  await notifyNewMessage(matchId, userId, partnerId, content);
  return dto;
}

/** At most ONE unread notification per conversation: later messages refresh it instead of piling up. */
async function notifyNewMessage(matchId: string, senderId: string, recipient: string, content: string) {
  const sender = await User.findById(senderId).select('name').lean();
  const title = `New message from ${(sender?.name ?? 'your match').split(' ')[0]}`;
  const body = content.length > 80 ? `${content.slice(0, 80)}…` : content;
  const link = `/chat/${matchId}`;
  const existing = await Notification.findOneAndUpdate(
    { recipient, type: 'NEW_MESSAGE', link, readAt: null },
    { $set: { title, body, createdAt: new Date() } },
    { new: true, timestamps: false },
  ).lean();
  if (existing) {
    emitToUser(recipient, 'notification:new', toNotificationDTO(existing as never));
    return;
  }
  await notify({ recipient, type: 'NEW_MESSAGE', title, body, link });
}

export async function markConversationRead(matchId: string, userId: string): Promise<number> {
  await assertChatAccess(matchId, userId, 'read');
  const readAt = new Date();
  const res = await Message.updateMany(
    { match: matchId, sender: { $ne: oid(userId) }, readAt: null },
    { $set: { readAt } },
  );
  await markLinkRead(userId, `/chat/${matchId}`);
  if (res.modifiedCount) emitToMatch(matchId, 'chat:read', { matchId, readerId: userId, readAt: readAt.toISOString() });
  return res.modifiedCount;
}

export async function totalUnreadMessages(userId: string): Promise<number> {
  const matches = await Match.find({ 'participants.user': userId, status: 'MUTUALLY_ACCEPTED' }).select('_id').lean();
  if (!matches.length) return 0;
  return Message.countDocuments({
    match: { $in: matches.map((m) => m._id) },
    sender: { $ne: oid(userId) },
    readAt: null,
  });
}
