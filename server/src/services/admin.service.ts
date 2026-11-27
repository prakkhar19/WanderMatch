import type {
  AccountStatus,
  AdminAnalyticsDTO,
  AdminMatchDTO,
  AdminOverviewDTO,
  AdminTripDTO,
  AdminUserDTO,
  AuditLogDTO,
  ReportDTO,
  ReportStatus,
} from '@wandermatch/shared';
import { toISODate } from '@wandermatch/shared';
import { AuditLog, Match, MatchRequest, Report, Trip, User } from '../models';
import { badRequest, escapeRegex, forbidden, notFound, pageMeta } from '../utils/http';
import { deactivateEngagements } from './account.service';
import { clientUrl, sendEmailSafe } from './email.service';
import { notify } from './notification.service';
import { PUBLIC_USER_FIELDS, toPublicUser } from './user.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lean = any;

/** Every sensitive administrative action goes through here. */
async function audit(
  actor: string,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Record<string, unknown>,
  ip: string,
) {
  await AuditLog.create({ actor, action, targetType, targetId, metadata, ip });
}

const toAdminUser = (u: Lean): AdminUserDTO => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  emailVerified: u.emailVerified,
  role: u.role,
  status: u.status as AccountStatus,
  statusReason: u.statusReason ?? '',
  city: u.profile?.city ?? '',
  country: u.profile?.country ?? '',
  lastActiveAt: u.lastActiveAt ? new Date(u.lastActiveAt).toISOString() : null,
  createdAt: new Date(u.createdAt).toISOString(),
});

async function dailyCounts(
  model: Lean,
  match: Record<string, unknown>,
  since: Date,
  field = 'createdAt',
): Promise<Map<string, number>> {
  const rows = await model.aggregate([
    { $match: { ...match, [field]: { $gte: since } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: `$${field}` } }, n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r: Lean) => [r._id as string, r.n as number]));
}

export async function getOverview(): Promise<AdminOverviewDTO> {
  const days = 14;
  const since = new Date(Date.now() - (days - 1) * 86_400_000);
  since.setUTCHours(0, 0, 0, 0);
  const activeSince = new Date(Date.now() - 30 * 86_400_000);
  const [
    users,
    activeUsers,
    trips,
    activeMatchRequests,
    successfulMatches,
    pendingReports,
    completedTrips,
    signups,
    tripTrend,
    matchTrend,
  ] = await Promise.all([
    User.countDocuments({ status: { $ne: 'DELETED' } }),
    User.countDocuments({ status: 'ACTIVE', lastActiveAt: { $gte: activeSince } }),
    Trip.countDocuments({}),
    MatchRequest.countDocuments({ status: { $in: ['SEARCHING', 'PROPOSED'] } }),
    Match.countDocuments({ status: { $in: ['MUTUALLY_ACCEPTED', 'COMPLETED'] } }),
    Report.countDocuments({ status: { $in: ['PENDING', 'IN_REVIEW'] } }),
    Trip.countDocuments({ status: 'COMPLETED' }),
    dailyCounts(User, {}, since),
    dailyCounts(Trip, {}, since),
    dailyCounts(Match, {}, since),
  ]);
  const trends = Array.from({ length: days }, (_, i) => {
    const date = toISODate(new Date(since.getTime() + i * 86_400_000));
    return {
      date,
      signups: signups.get(date) ?? 0,
      trips: tripTrend.get(date) ?? 0,
      matches: matchTrend.get(date) ?? 0,
    };
  });
  return { users, activeUsers, trips, activeMatchRequests, successfulMatches, pendingReports, completedTrips, trends };
}

const groupBy = async (model: Lean, field: string, limit = 12) =>
  (
    await model.aggregate([
      { $group: { _id: `$${field}`, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: limit },
    ])
  ).map((r: Lean) => ({
    key: String(r._id ?? 'Unknown'),
    count: r.count as number,
  }));

export async function getAnalytics(): Promise<AdminAnalyticsDTO> {
  const [tripsByType, tripsByStatus, matchesByStatus, topDestinations, reportsByReason, scoreAgg, decided] =
    await Promise.all([
      groupBy(Trip, 'type'),
      groupBy(Trip, 'status'),
      groupBy(Match, 'status'),
      groupBy(Trip, 'destination', 8),
      groupBy(Report, 'reason'),
      Match.aggregate([{ $group: { _id: null, avg: { $avg: '$score' } } }]),
      Match.aggregate([
        { $match: { status: { $in: ['MUTUALLY_ACCEPTED', 'COMPLETED', 'REJECTED', 'EXPIRED'] } } },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            accepted: { $sum: { $cond: [{ $in: ['$status', ['MUTUALLY_ACCEPTED', 'COMPLETED']] }, 1, 0] } },
          },
        },
      ]),
    ]);
  return {
    tripsByType,
    tripsByStatus,
    matchesByStatus,
    topDestinations,
    reportsByReason,
    averageMatchScore: scoreAgg[0]?.avg != null ? Math.round(scoreAgg[0].avg) : null,
    acceptanceRate: decided[0]?.total ? Math.round((decided[0].accepted / decided[0].total) * 100) : null,
  };
}

/* -------------------------------------------------------------------- users */

export async function listUsers(q: { page: number; limit: number; q?: string; status?: string }) {
  const filter: Record<string, unknown> = {};
  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }
  if (q.status) filter.status = q.status;
  const [rows, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    User.countDocuments(filter),
  ]);
  return { items: rows.map(toAdminUser), meta: pageMeta(q.page, q.limit, total) };
}

export async function getUser(userId: string): Promise<AdminUserDTO> {
  const user = await User.findById(userId).lean();
  if (!user) throw notFound('User');
  const [tripCount, reportCount] = await Promise.all([
    Trip.countDocuments({ creator: userId }),
    Report.countDocuments({ reportedUser: userId }),
  ]);
  return { ...toAdminUser(user), tripCount, reportCount };
}

export async function setUserStatus(
  adminId: string,
  userId: string,
  status: 'ACTIVE' | 'SUSPENDED' | 'BANNED',
  reason: string,
  ip: string,
): Promise<AdminUserDTO> {
  if (adminId === userId) throw badRequest('You cannot change the status of your own account.', 'CANNOT_MODERATE_SELF');
  const user = await User.findById(userId);
  if (!user) throw notFound('User');
  if (user.role === 'ADMIN')
    throw forbidden('Administrator accounts cannot be moderated from the dashboard.', 'CANNOT_MODERATE_ADMIN');
  if (user.status === 'DELETED') throw badRequest('This account has been deleted.', 'ACCOUNT_DELETED');
  const previous = user.status;
  if (previous === status) return getUser(userId);
  user.status = status;
  user.statusReason = status === 'ACTIVE' ? '' : reason;
  if (status === 'ACTIVE') user.deletion = { requestedAt: null, reason: '', anonymizedAt: null };
  await user.save();
  if (status !== 'ACTIVE') await deactivateEngagements(userId, `ADMIN_${status}`);
  await audit(
    adminId,
    `user.${status === 'ACTIVE' ? 'restore' : status.toLowerCase()}`,
    'User',
    userId,
    { previous, status, reason },
    ip,
  );

  const subject =
    status === 'ACTIVE'
      ? 'Your WanderMatch account has been restored'
      : status === 'SUSPENDED'
        ? 'Your WanderMatch account has been suspended'
        : 'Your WanderMatch account has been disabled';
  sendEmailSafe({
    to: user.email,
    subject,
    heading: subject,
    paragraphs: [
      `Hi ${user.name.split(' ')[0]},`,
      status === 'ACTIVE'
        ? 'You can sign in and use WanderMatch again.'
        : `Reason given by our moderation team: ${reason}`,
      'If you believe this is a mistake, reply via the contact page.',
    ],
    cta: { label: 'Contact support', url: clientUrl('/contact') },
  });
  if (status === 'ACTIVE')
    await notify({
      recipient: userId,
      type: 'ACCOUNT_ALERT',
      title: 'Your account has been restored',
      body: 'Welcome back. You can use WanderMatch again.',
      link: '/dashboard',
    });
  return getUser(userId);
}

/* -------------------------------------------------------------------- trips */

export async function listTrips(q: { page: number; limit: number; q?: string; status?: string }) {
  const filter: Record<string, unknown> = {};
  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), 'i');
    filter.$or = [{ title: rx }, { destination: rx }, { country: rx }];
  }
  if (q.status === 'HIDDEN') filter['moderation.hidden'] = true;
  else if (q.status) filter.status = q.status;
  const [rows, total] = await Promise.all([
    Trip.find(filter)
      .populate({ path: 'creator', select: 'name email' })
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Trip.countDocuments(filter),
  ]);
  const items: AdminTripDTO[] = rows.map((t: Lean) => ({
    id: String(t._id),
    title: t.title,
    destination: t.destination,
    country: t.country,
    type: t.type,
    status: t.status,
    visibility: t.visibility,
    startDate: toISODate(t.startDate),
    endDate: toISODate(t.endDate),
    memberCount: t.memberCount,
    maxTravelers: t.maxTravelers,
    creator: { id: String(t.creator?._id ?? ''), name: t.creator?.name ?? 'Unknown', email: t.creator?.email ?? '' },
    hidden: Boolean(t.moderation?.hidden),
    hiddenReason: t.moderation?.reason ?? '',
    createdAt: new Date(t.createdAt).toISOString(),
  }));
  return { items, meta: pageMeta(q.page, q.limit, total) };
}

/** Hiding removes a trip from public discovery without deleting anyone's planning data. */
export async function moderateTrip(
  adminId: string,
  tripId: string,
  hidden: boolean,
  reason: string,
  ip: string,
): Promise<void> {
  const trip = await Trip.findByIdAndUpdate(tripId, {
    $set: { 'moderation.hidden': hidden, 'moderation.reason': hidden ? reason : '' },
  }).lean();
  if (!trip) throw notFound('Trip');
  await audit(adminId, hidden ? 'trip.hide' : 'trip.unhide', 'Trip', tripId, { reason, title: trip.title }, ip);
  await notify({
    recipient: String(trip.creator),
    type: 'SAFETY_ALERT',
    title: hidden
      ? `Your trip "${trip.title}" was hidden from discovery`
      : `Your trip "${trip.title}" is visible again`,
    body: hidden
      ? `Our moderation team hid this trip from public discovery. Reason: ${reason}`
      : 'Our moderation team restored this trip to public discovery.',
    link: `/trips/${tripId}`,
  });
}

/* ------------------------------------------------------------------ matches */

export async function listMatches(q: { page: number; limit: number; status?: string }) {
  const filter: Record<string, unknown> = q.status ? { status: q.status } : {};
  const [rows, total] = await Promise.all([
    Match.find(filter)
      .populate({ path: 'participants.user', select: 'name email' })
      .populate({ path: 'participants.request', select: 'destination' })
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Match.countDocuments(filter),
  ]);
  const items: AdminMatchDTO[] = rows.map((m: Lean) => ({
    id: String(m._id),
    status: m.status,
    score: m.score,
    destination: m.participants[0]?.request?.destination ?? '',
    participants: m.participants.map((p: Lean) => ({
      id: String(p.user?._id ?? ''),
      name: p.user?.name ?? 'Unknown',
      email: p.user?.email ?? '',
      decision: p.decision,
    })),
    explanations: m.explanations ?? [],
    closedReason: m.closedReason ?? null,
    expiresAt: new Date(m.expiresAt).toISOString(),
    createdAt: new Date(m.createdAt).toISOString(),
    updatedAt: new Date(m.updatedAt).toISOString(),
  }));
  return { items, meta: pageMeta(q.page, q.limit, total) };
}

/* ------------------------------------------------------------------ reports */

const reportPopulate = [
  { path: 'reporter', select: `${PUBLIC_USER_FIELDS} email` },
  { path: 'reportedUser', select: `${PUBLIC_USER_FIELDS} email` },
  { path: 'assignedTo', select: PUBLIC_USER_FIELDS },
  { path: 'adminNotes.author', select: 'name' },
];

const toReportDTO = (r: Lean): ReportDTO => ({
  id: String(r._id),
  reporter: { ...toPublicUser(r.reporter, 'limited'), email: r.reporter?.email },
  reportedUser: r.reportedUser
    ? { ...toPublicUser(r.reportedUser, 'limited'), email: r.reportedUser.email, status: r.reportedUser.status }
    : null,
  targetType: r.targetType,
  targetId: String(r.targetId),
  targetPreview: r.targetPreview ?? '',
  reason: r.reason,
  description: r.description ?? '',
  status: r.status as ReportStatus,
  assignedTo: r.assignedTo ? toPublicUser(r.assignedTo, 'limited') : null,
  adminNotes: (r.adminNotes ?? []).map((n: Lean) => ({
    author: n.author?.name ?? 'Admin',
    note: n.note,
    at: new Date(n.at).toISOString(),
  })),
  resolution: r.resolution ?? '',
  createdAt: new Date(r.createdAt).toISOString(),
  updatedAt: new Date(r.updatedAt).toISOString(),
});

export async function listReports(q: { page: number; limit: number; status?: string }) {
  const filter: Record<string, unknown> = q.status ? { status: q.status } : {};
  const [rows, total] = await Promise.all([
    Report.find(filter)
      .populate(reportPopulate)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Report.countDocuments(filter),
  ]);
  return { items: rows.map(toReportDTO), meta: pageMeta(q.page, q.limit, total) };
}

export async function updateReport(
  adminId: string,
  reportId: string,
  input: { status?: ReportStatus; assignToMe?: boolean; note?: string; resolution?: string },
  ip: string,
): Promise<ReportDTO> {
  const report = await Report.findById(reportId);
  if (!report) throw notFound('Report');
  const changes: Record<string, unknown> = {};
  if (input.assignToMe !== undefined) {
    report.assignedTo = input.assignToMe ? (adminId as never) : null;
    if (input.assignToMe && report.status === 'PENDING') report.status = 'IN_REVIEW';
    changes.assignedTo = input.assignToMe ? adminId : null;
  }
  if (input.note) {
    report.adminNotes.push({ author: adminId as never, note: input.note, at: new Date() });
    changes.note = true;
  }
  if (input.resolution !== undefined) report.resolution = input.resolution;
  if (input.status && input.status !== report.status) {
    if ((input.status === 'RESOLVED' || input.status === 'DISMISSED') && !(input.resolution ?? report.resolution)) {
      throw badRequest('Add a short resolution summary before closing a report.', 'RESOLUTION_REQUIRED');
    }
    changes.status = { from: report.status, to: input.status };
    report.status = input.status;
    report.resolvedAt = input.status === 'RESOLVED' || input.status === 'DISMISSED' ? new Date() : null;
  }
  await report.save();
  await audit(adminId, 'report.update', 'Report', reportId, changes, ip);
  return toReportDTO(await Report.findById(reportId).populate(reportPopulate).lean());
}

export async function listAuditLogs(q: { page: number; limit: number }) {
  const [rows, total] = await Promise.all([
    AuditLog.find({})
      .populate({ path: 'actor', select: 'name' })
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    AuditLog.countDocuments({}),
  ]);
  const items: AuditLogDTO[] = rows.map((r: Lean) => ({
    id: String(r._id),
    actor: r.actor?.name ?? 'System',
    action: r.action,
    targetType: r.targetType,
    targetId: r.targetId,
    metadata: r.metadata ?? {},
    createdAt: new Date(r.createdAt).toISOString(),
  }));
  return { items, meta: pageMeta(q.page, q.limit, total) };
}
