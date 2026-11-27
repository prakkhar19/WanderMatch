import type { NotificationDTO, NotificationType } from '@wandermatch/shared';
import { logger } from '../config/logger';
import { Notification, User } from '../models';
import { emitToUser } from '../sockets/hub';
import { pageMeta } from '../utils/http';
import { clientUrl, sendEmailSafe } from './email.service';

type Lean = {
  _id: unknown;
  type: string;
  title: string;
  body: string;
  link?: string | null;
  readAt?: Date | null;
  createdAt: Date;
};

export const toNotificationDTO = (n: Lean): NotificationDTO => ({
  id: String(n._id),
  type: n.type as NotificationType,
  title: n.title,
  body: n.body,
  link: n.link ?? null,
  read: Boolean(n.readAt),
  createdAt: n.createdAt.toISOString(),
});

const TRIP_TYPES: NotificationType[] = ['TRIP_UPDATE', 'ITINERARY_UPDATE', 'EXPENSE_UPDATE'];
const MATCH_EMAIL_TYPES: NotificationType[] = ['MATCH_PROPOSAL', 'MATCH_MUTUAL'];

export interface NotifyInput {
  recipient: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  /** Identical keys for one recipient are delivered once. */
  dedupeKey?: string;
}

/**
 * Persists an in-app notification, pushes it over Socket.IO and (for a few
 * important types) emails it — all subject to the recipient's preferences.
 * Never throws: a notification failure must not fail the business action.
 */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    const user = await User.findById(input.recipient).select('email name notificationPrefs status').lean();
    if (!user || user.status !== 'ACTIVE') return;
    const prefs = user.notificationPrefs;
    if (input.type === 'NEW_MESSAGE' && prefs?.inAppMessages === false) return;
    if (TRIP_TYPES.includes(input.type) && prefs?.inAppTripUpdates === false) return;

    let doc;
    try {
      doc = await Notification.create({
        recipient: input.recipient,
        type: input.type,
        title: input.title,
        body: input.body ?? '',
        link: input.link ?? null,
        ...(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}),
      });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) return; // duplicate event — already delivered
      throw err;
    }
    emitToUser(input.recipient, 'notification:new', toNotificationDTO(doc.toObject() as unknown as Lean));

    const wantsEmail =
      (MATCH_EMAIL_TYPES.includes(input.type) && prefs?.emailMatches !== false) ||
      (input.type === 'TRIP_INVITATION' && prefs?.emailTripUpdates !== false) ||
      input.type === 'SAFETY_ALERT' ||
      input.type === 'ACCOUNT_ALERT';
    if (wantsEmail) {
      sendEmailSafe({
        to: user.email,
        subject: input.title,
        heading: input.title,
        paragraphs: [`Hi ${user.name.split(' ')[0]},`, input.body ?? ''].filter(Boolean),
        ...(input.link ? { cta: { label: 'Open WanderMatch', url: clientUrl(input.link) } } : {}),
      });
    }
  } catch (err) {
    logger.error({ err, type: input.type }, 'Failed to create notification');
  }
}

export async function listNotifications(userId: string, page: number, limit: number, unreadOnly: boolean) {
  const filter = { recipient: userId, ...(unreadOnly ? { readAt: null } : {}) };
  const [items, total] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter),
  ]);
  return { items: items.map((n) => toNotificationDTO(n as unknown as Lean)), meta: pageMeta(page, limit, total) };
}

export const unreadCount = (userId: string) => Notification.countDocuments({ recipient: userId, readAt: null });

/** Idempotent: returns false only when the notification is not the caller's (or does not exist). */
export async function markRead(userId: string, id: string) {
  const doc = await Notification.findOneAndUpdate({ _id: id, recipient: userId }, [
    { $set: { readAt: { $ifNull: ['$readAt', '$$NOW'] } } },
  ]).lean();
  return Boolean(doc);
}
export async function markAllRead(userId: string) {
  const res = await Notification.updateMany({ recipient: userId, readAt: null }, { $set: { readAt: new Date() } });
  return res.modifiedCount;
}
/** Chat notifications for a conversation are cleared when the conversation is read. */
export async function markLinkRead(userId: string, link: string) {
  await Notification.updateMany({ recipient: userId, link, readAt: null }, { $set: { readAt: new Date() } });
}
