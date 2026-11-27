import type { PublicUser, ReportCreateInput } from '@wandermatch/shared';
import { logger } from '../config/logger';
import { AuditLog, Block, Match, Message, Report, Trip, User } from '../models';
import { deactivateEngagements } from './account.service';
import { badRequest, conflict, notFound } from '../utils/http';
import { endMatchesBetween } from './matching/engine';
import { PUBLIC_USER_FIELDS, toPublicUser } from './user.service';

/**
 * Blocking is silent: the blocked person is never notified. It immediately
 * ends any active match (closing chat), removes each from the other's matching
 * pool and hides profiles and public trips in both directions.
 */
export async function blockUser(blockerId: string, blockedId: string): Promise<void> {
  if (blockerId === blockedId) throw badRequest('You cannot block yourself.', 'CANNOT_BLOCK_SELF');
  if (!(await User.exists({ _id: blockedId }))) throw notFound('Traveller');
  await Block.updateOne(
    { blocker: blockerId, blocked: blockedId },
    { $setOnInsert: { blocker: blockerId, blocked: blockedId } },
    { upsert: true },
  );
  await endMatchesBetween(blockerId, blockedId, blockerId);
}

export async function unblockUser(blockerId: string, blockedId: string): Promise<void> {
  await Block.deleteOne({ blocker: blockerId, blocked: blockedId });
}

export async function listBlocked(userId: string): Promise<PublicUser[]> {
  const rows = await Block.find({ blocker: userId })
    .populate({ path: 'blocked', select: PUBLIC_USER_FIELDS })
    .sort({ createdAt: -1 })
    .lean();
  return rows.map((r) => toPublicUser(r.blocked, 'limited'));
}

/**
 * Files a report. The reporter must actually be able to see the thing they are
 * reporting (so ids cannot be probed), and their identity is only ever visible
 * to administrators.
 */
export async function createReport(reporterId: string, input: ReportCreateInput): Promise<{ id: string }> {
  let reportedUser: string | null = null;
  let preview = '';

  if (input.targetType === 'USER') {
    const user = await User.findById(input.targetId).select('name').lean();
    if (!user) throw notFound('Traveller');
    reportedUser = String(user._id);
    preview = `Profile: ${user.name}`;
  } else if (input.targetType === 'TRIP') {
    const trip = await Trip.findById(input.targetId).select('title creator visibility destination').lean();
    if (!trip) throw notFound('Trip');
    reportedUser = String(trip.creator);
    preview = `Trip: ${trip.title} (${trip.destination})`;
  } else if (input.targetType === 'MATCH') {
    const match = await Match.findOne({ _id: input.targetId, 'participants.user': reporterId })
      .select('participants')
      .lean();
    if (!match) throw notFound('Match');
    reportedUser = String(match.participants.find((p) => String(p.user) !== reporterId)!.user);
    preview = 'Unknown Duo match';
  } else {
    const message = await Message.findById(input.targetId).lean();
    const match = message
      ? await Match.findOne({ _id: message.match, 'participants.user': reporterId }).select('_id').lean()
      : null;
    if (!message || !match) throw notFound('Message');
    if (String(message.sender) === reporterId)
      throw badRequest('You cannot report your own message.', 'CANNOT_REPORT_SELF');
    reportedUser = String(message.sender);
    preview = `Message: "${message.content.slice(0, 300)}"`;
  }
  if (reportedUser === reporterId) throw badRequest('You cannot report yourself.', 'CANNOT_REPORT_SELF');

  const duplicate = await Report.exists({
    reporter: reporterId,
    targetType: input.targetType,
    targetId: input.targetId,
    status: { $in: ['PENDING', 'IN_REVIEW'] },
  });
  if (duplicate) throw conflict('You have already reported this. Our team is reviewing it.', 'ALREADY_REPORTED');

  const report = await Report.create({
    reporter: reporterId,
    reportedUser,
    targetType: input.targetType,
    targetId: input.targetId,
    targetPreview: preview,
    reason: input.reason,
    description: input.description,
  });
  if (reportedUser)
    await autoModerate(reportedUser).catch((err) => logger.error({ err }, 'Auto-moderation check failed'));
  return { id: String(report._id) };
}

/** Distinct reporters within the window that trigger an automatic, reversible suspension. */
export const AUTO_SUSPEND_REPORTERS = 3;
const AUTO_SUSPEND_WINDOW_DAYS = 30;

/**
 * Suspicious-activity safeguard: when several different people report the same
 * account in a short period it is suspended pending human review. An admin can
 * restore it; the action is written to the audit log as a system action.
 */
async function autoModerate(userId: string): Promise<void> {
  const since = new Date(Date.now() - AUTO_SUSPEND_WINDOW_DAYS * 86_400_000);
  const reporters = await Report.distinct('reporter', {
    reportedUser: userId,
    status: { $in: ['PENDING', 'IN_REVIEW'] },
    createdAt: { $gte: since },
  });
  if (reporters.length < AUTO_SUSPEND_REPORTERS) return;
  const reason = `Automatically suspended pending review: reported by ${reporters.length} different travellers within ${AUTO_SUSPEND_WINDOW_DAYS} days.`;
  const res = await User.updateOne(
    { _id: userId, status: 'ACTIVE', role: 'USER' },
    { $set: { status: 'SUSPENDED', statusReason: reason } },
  );
  if (!res.modifiedCount) return;
  await deactivateEngagements(userId, 'AUTO_SUSPENDED');
  await AuditLog.create({
    actor: null,
    action: 'user.auto_suspend',
    targetType: 'User',
    targetId: userId,
    metadata: { reporters: reporters.length },
  });
}
