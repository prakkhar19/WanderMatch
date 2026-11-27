import { logger } from '../config/logger';
import { MatchRequest, Notification, SavedItem, Token, TripMembership, User } from '../models';
import { disconnectUser } from '../sockets/hub';
import { randomToken } from '../utils/crypto';
import { hashPassword, verifyPassword } from './auth.service';
import { withdrawUserFromMatching } from './matching/engine';
import { revokeAllSessions } from './token.service';

/** How long a deletion request can still be reversed by support before data is anonymised. */
export const DELETION_GRACE_DAYS = 30;

/** Signs the user out everywhere and removes them from matching and chat. */
export async function deactivateEngagements(userId: string, reason: string): Promise<void> {
  await revokeAllSessions(userId, reason);
  disconnectUser(userId);
  await withdrawUserFromMatching(userId, reason);
}

/**
 * Account deletion request. The account is disabled immediately; personal data
 * is anonymised by `anonymizeDueAccounts` after the grace period.
 */
export async function requestAccountDeletion(
  userId: string,
  password: string,
  reason: string | undefined,
): Promise<void> {
  await verifyPassword(userId, password);
  await User.updateOne(
    { _id: userId },
    { $set: { status: 'PENDING_DELETION', 'deletion.requestedAt': new Date(), 'deletion.reason': reason ?? '' } },
  );
  await deactivateEngagements(userId, 'ACCOUNT_DELETION');
}

/**
 * Irreversibly strips personal data from accounts whose grace period has ended.
 * Content other people rely on (messages they received, shared expenses) is
 * kept but now points at an anonymous "Deleted traveller".
 */
export async function anonymizeDueAccounts(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - DELETION_GRACE_DAYS * 86_400_000);
  const due = await User.find({ status: 'PENDING_DELETION', 'deletion.requestedAt': { $lte: cutoff } })
    .select('_id')
    .limit(200)
    .lean();
  for (const { _id } of due) {
    try {
      await User.updateOne(
        { _id },
        {
          $set: {
            name: 'Deleted traveller',
            email: `deleted-${String(_id)}@deleted.invalid`,
            passwordHash: await hashPassword(randomToken(32)),
            avatarUrl: null,
            emailVerified: false,
            status: 'DELETED',
            dateOfBirth: new Date('1970-01-01T00:00:00Z'),
            profile: {},
            'deletion.anonymizedAt': now,
            'deletion.reason': '',
          },
        },
      );
      await Promise.all([
        Notification.deleteMany({ recipient: _id }),
        SavedItem.deleteMany({ user: _id }),
        Token.deleteMany({ user: _id }),
        MatchRequest.updateMany({ user: _id }, { $set: { note: '' } }),
        TripMembership.updateMany({ user: _id, status: { $in: ['ACTIVE', 'INVITED'] } }, { $set: { status: 'LEFT' } }),
      ]);
    } catch (err) {
      logger.error({ err, userId: String(_id) }, 'Failed to anonymise account');
    }
  }
  return due.length;
}
