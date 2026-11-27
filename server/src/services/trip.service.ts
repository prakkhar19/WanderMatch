import mongoose from 'mongoose';
import {
  inclusiveDays,
  normalizePlace,
  parseISODate,
  toISODate,
  type CurrencyCode,
  type Interest,
  type MemberRole,
  type MembershipStatus,
  type TripActivityDTO,
  type TripCreateInput,
  type TripDTO,
  type TripMemberDTO,
  type TripStatus,
  type TripUpdateInput,
} from '@wandermatch/shared';
import { withTransaction } from '../config/db';
import {
  Destination,
  Expense,
  ItineraryItem,
  MatchRequest,
  SavedItem,
  Settlement,
  Trip,
  TripActivity,
  TripMembership,
  User,
} from '../models';
import { badRequest, conflict, escapeRegex, forbidden, notFound, pageMeta } from '../utils/http';
import { notify } from './notification.service';
import { PUBLIC_USER_FIELDS, blockedUserIds, isBlockedEitherWay, toPublicUser } from './user.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lean = any;
const oid = (id: string) => new mongoose.Types.ObjectId(id);

/* -------------------------------------------------------------- destination */

export interface ResolvedDestination {
  destination: string;
  country: string;
  destinationKey: string;
  destinationRef: mongoose.Types.ObjectId | null;
  regionKey: string | null;
  location: { lat: number; lng: number } | null;
  imageUrl: string | null;
}

/** Maps free-text or a picked destination onto the curated dataset when possible. */
export async function resolveDestination(
  destination: string,
  country: string,
  destinationId?: string | null,
): Promise<ResolvedDestination> {
  const key = normalizePlace(destination, country);
  const doc = destinationId
    ? await Destination.findById(destinationId).lean()
    : await Destination.findOne({ key }).lean();
  if (destinationId && !doc) throw badRequest('That destination no longer exists', 'DESTINATION_NOT_FOUND');
  if (doc) {
    return {
      destination: doc.name,
      country: doc.country,
      destinationKey: doc.key,
      destinationRef: doc._id,
      regionKey: doc.regionKey,
      location: doc.location ? { lat: doc.location.lat, lng: doc.location.lng } : null,
      imageUrl: doc.imageUrl || null,
    };
  }
  return {
    destination,
    country,
    destinationKey: key,
    destinationRef: null,
    regionKey: null,
    location: null,
    imageUrl: null,
  };
}

/* --------------------------------------------------------------- serialise */

export function toTripDTO(
  trip: Lean,
  opts: {
    membership?: Lean | null;
    members?: TripMemberDTO[];
    saved?: boolean;
    creatorLevel?: 'full' | 'preview' | 'limited';
  } = {},
): TripDTO {
  const isMember = opts.membership?.status === 'ACTIVE';
  return {
    id: String(trip._id),
    title: trip.title,
    description: trip.description ?? '',
    destination: trip.destination,
    country: trip.country,
    destinationId: trip.destinationRef ? String(trip.destinationRef) : null,
    imageUrl: trip.imageUrl ?? null,
    startDate: toISODate(trip.startDate),
    endDate: toISODate(trip.endDate),
    days: inclusiveDays(trip.startDate, trip.endDate),
    budgetMinor: trip.budgetMinor ?? null,
    currency: trip.currency as CurrencyCode,
    maxTravelers: trip.maxTravelers,
    memberCount: trip.memberCount,
    type: trip.type,
    status: trip.status,
    visibility: trip.visibility,
    travelStyle: trip.travelStyle ?? null,
    interests: (trip.interests ?? []) as Interest[],
    accommodation: trip.accommodation ?? null,
    creator: toPublicUser(trip.creator, opts.creatorLevel ?? (isMember ? 'full' : 'preview')),
    createdAt: new Date(trip.createdAt).toISOString(),
    updatedAt: new Date(trip.updatedAt).toISOString(),
    ...(opts.saved !== undefined ? { saved: opts.saved } : {}),
    ...(opts.membership !== undefined
      ? {
          myRole: (opts.membership?.role ?? null) as MemberRole | null,
          myMembershipStatus: (opts.membership?.status ?? null) as MembershipStatus | null,
        }
      : {}),
    ...(opts.members ? { members: opts.members } : {}),
    ...(isMember
      ? { matchId: trip.match ? String(trip.match) : null, hiddenByModeration: Boolean(trip.moderation?.hidden) }
      : {}),
  };
}

const populateCreator = { path: 'creator', select: PUBLIC_USER_FIELDS };

/* ------------------------------------------------------------------ access */

export interface TripAccess {
  trip: Lean;
  membership: Lean | null;
  isMember: boolean;
  isOwner: boolean;
}

/**
 * Central authorisation for anything trip-scoped.
 *  - Active members see everything; invitees see the summary.
 *  - Everyone else only sees PUBLIC, non-draft, non-hidden trips.
 *  - Anything else is reported as "not found" so private trips cannot be probed.
 */
export async function getTripAccess(tripId: string, userId: string | null): Promise<TripAccess> {
  const trip = await Trip.findById(tripId).populate(populateCreator).lean();
  if (!trip) throw notFound('Trip');
  const membership = userId ? await TripMembership.findOne({ trip: tripId, user: userId }).lean() : null;
  const isMember = membership?.status === 'ACTIVE';
  const isInvited = membership?.status === 'INVITED';
  const publiclyVisible = trip.visibility === 'PUBLIC' && trip.status !== 'DRAFT' && !trip.moderation?.hidden;
  if (!isMember && !isInvited && !publiclyVisible) throw notFound('Trip');
  if (!isMember && userId && (await isBlockedEitherWay(userId, String((trip.creator as Lean)?._id ?? trip.creator))))
    throw notFound('Trip');
  return { trip, membership, isMember, isOwner: isMember && membership?.role === 'OWNER' };
}

/** Members only — used by itinerary, expenses and activity history. */
export async function requireMember(tripId: string, userId: string): Promise<TripAccess> {
  const access = await getTripAccess(tripId, userId);
  if (!access.isMember) throw forbidden('Only members of this trip can do that.', 'NOT_A_MEMBER');
  return access;
}

export async function requireOwner(tripId: string, userId: string): Promise<TripAccess> {
  const access = await requireMember(tripId, userId);
  if (!access.isOwner) throw forbidden('Only the trip owner can do that.', 'OWNER_ONLY');
  return access;
}

/** Trips that are finished cannot be changed by collaborators. */
export function assertWritable(trip: Lean) {
  if (trip.status === 'CANCELLED')
    throw conflict('This trip was cancelled and can no longer be changed.', 'TRIP_CLOSED');
}

export async function activeMemberIds(tripId: string): Promise<string[]> {
  const rows = await TripMembership.find({ trip: tripId, status: 'ACTIVE' }).select('user').lean();
  return rows.map((r) => String(r.user));
}

async function loadMembers(tripId: string, includeInvited: boolean): Promise<TripMemberDTO[]> {
  const rows = await TripMembership.find({
    trip: tripId,
    status: { $in: includeInvited ? ['ACTIVE', 'INVITED'] : ['ACTIVE'] },
  })
    .populate({ path: 'user', select: PUBLIC_USER_FIELDS })
    .sort({ role: -1, createdAt: 1 })
    .lean();
  return rows.map((m) => ({
    id: String(m._id),
    user: toPublicUser(m.user, 'full'),
    role: m.role as MemberRole,
    status: m.status as MembershipStatus,
    joinedAt: m.joinedAt ? new Date(m.joinedAt).toISOString() : null,
  }));
}

export async function logActivity(
  tripId: string,
  actor: string,
  area: 'TRIP' | 'MEMBERS' | 'ITINERARY' | 'EXPENSES',
  action: string,
  summary: string,
  metadata: Record<string, unknown> = {},
) {
  await TripActivity.create({ trip: tripId, actor, area, action, summary, metadata });
}

/** Tell every other active member that something changed. */
export async function notifyMembers(
  tripId: string,
  actorId: string,
  type: 'TRIP_UPDATE' | 'ITINERARY_UPDATE' | 'EXPENSE_UPDATE',
  title: string,
  body: string,
  link: string,
  dedupeKey?: string,
) {
  const ids = (await activeMemberIds(tripId)).filter((id) => id !== actorId);
  await Promise.all(
    ids.map((recipient) => notify({ recipient, type, title, body, link, ...(dedupeKey ? { dedupeKey } : {}) })),
  );
}

/* -------------------------------------------------------------------- CRUD */

export async function createTripRecord(
  userId: string,
  data: Record<string, unknown>,
  session?: mongoose.ClientSession,
): Promise<Lean> {
  const [trip] = await Trip.create([{ ...data, creator: userId, memberCount: 1 }], { session });
  await TripMembership.create(
    [{ trip: trip!._id, user: userId, role: 'OWNER', status: 'ACTIVE', joinedAt: new Date() }],
    { session },
  );
  return trip!;
}

export async function createTrip(userId: string, input: TripCreateInput): Promise<TripDTO> {
  const place = await resolveDestination(input.destination, input.country, input.destinationId);
  const trip = await withTransaction((session) =>
    createTripRecord(
      userId,
      {
        title: input.title,
        description: input.description,
        destination: place.destination,
        country: place.country,
        destinationKey: place.destinationKey,
        destinationRef: place.destinationRef,
        imageUrl: place.imageUrl,
        startDate: parseISODate(input.startDate),
        endDate: parseISODate(input.endDate),
        budgetMinor: input.budgetMinor,
        currency: input.currency,
        maxTravelers: input.maxTravelers,
        type: input.type,
        status: input.status,
        // Unknown Duo proposals are matched privately and never listed publicly.
        visibility: input.type === 'UNKNOWN_DUO' ? 'PRIVATE' : input.visibility,
        travelStyle: input.travelStyle,
        interests: input.interests,
        accommodation: input.accommodation,
      },
      session,
    ),
  );
  await logActivity(String(trip._id), userId, 'TRIP', 'created', 'Created the trip');
  return getTrip(String(trip._id), userId);
}

export async function getTrip(tripId: string, userId: string | null): Promise<TripDTO> {
  const access = await getTripAccess(tripId, userId);
  const [members, saved] = await Promise.all([
    access.isMember ? loadMembers(tripId, true) : Promise.resolve(undefined),
    userId ? SavedItem.exists({ user: userId, kind: 'TRIP', itemId: tripId }) : Promise.resolve(null),
  ]);
  return toTripDTO(access.trip, {
    membership: access.membership,
    ...(members ? { members } : {}),
    saved: Boolean(saved),
  });
}

export async function listMyTrips(userId: string, q: { page: number; limit: number; status?: string; type?: string }) {
  const memberships = await TripMembership.find({ user: userId, status: 'ACTIVE' }).select('trip role status').lean();
  const byTrip = new Map(memberships.map((m) => [String(m.trip), m]));
  const filter: Record<string, unknown> = { _id: { $in: memberships.map((m) => m.trip) } };
  if (q.status) filter.status = q.status;
  if (q.type) filter.type = q.type;
  const [items, total] = await Promise.all([
    Trip.find(filter)
      .populate(populateCreator)
      .sort({ startDate: -1, _id: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Trip.countDocuments(filter),
  ]);
  return {
    items: items.map((t) => toTripDTO(t, { membership: byTrip.get(String(t._id)) ?? null })),
    meta: pageMeta(q.page, q.limit, total),
  };
}

export async function listInvitations(userId: string): Promise<TripDTO[]> {
  const memberships = await TripMembership.find({ user: userId, status: 'INVITED' }).select('trip role status').lean();
  if (!memberships.length) return [];
  const byTrip = new Map(memberships.map((m) => [String(m.trip), m]));
  const trips = await Trip.find({
    _id: { $in: memberships.map((m) => m.trip) },
    status: { $nin: ['CANCELLED', 'COMPLETED'] },
  })
    .populate(populateCreator)
    .sort({ startDate: 1 })
    .lean();
  return trips.map((t) => toTripDTO(t, { membership: byTrip.get(String(t._id)) ?? null, creatorLevel: 'full' }));
}

export interface DiscoveryQuery {
  page: number;
  limit: number;
  q?: string;
  country?: string;
  from?: string;
  to?: string;
  budgetMaxMinor?: number;
  currency?: CurrencyCode;
  style?: string;
  interests?: string[];
  type?: string;
  groupSize?: number;
  destinationKey?: string;
}

/** Public trip discovery — filtering, sorting and paging all happen in MongoDB. */
export async function discoverTrips(viewerId: string | null, q: DiscoveryQuery) {
  const filter: Record<string, unknown> = {
    visibility: 'PUBLIC',
    status: { $in: ['OPEN', 'FULL', 'IN_PROGRESS'] },
    'moderation.hidden': { $ne: true },
    type: q.type ?? { $ne: 'UNKNOWN_DUO' },
    endDate: { $gte: q.from ? parseISODate(q.from) : new Date(Date.now() - 86_400_000) },
  };
  if (q.to) filter.startDate = { $lte: parseISODate(q.to) };
  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), 'i');
    filter.$or = [{ destination: rx }, { country: rx }, { title: rx }];
  }
  if (q.country) filter.country = new RegExp(`^${escapeRegex(q.country)}$`, 'i');
  if (q.destinationKey) filter.destinationKey = q.destinationKey;
  if (q.style) filter.travelStyle = q.style;
  if (q.interests?.length) filter.interests = { $in: q.interests };
  if (q.groupSize) filter.maxTravelers = { $lte: q.groupSize };
  if (q.budgetMaxMinor != null) {
    // Budgets are only comparable within one currency, so the filter is currency-scoped.
    filter.currency = q.currency ?? 'INR';
    filter.budgetMinor = { $ne: null, $lte: q.budgetMaxMinor };
  }
  if (viewerId) {
    const blocked = await blockedUserIds(viewerId);
    if (blocked.length) filter.creator = { $nin: blocked.map(oid) };
  }
  const [items, total, saved] = await Promise.all([
    Trip.find(filter)
      .populate(populateCreator)
      .sort({ startDate: 1, _id: 1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Trip.countDocuments(filter),
    viewerId ? SavedItem.find({ user: viewerId, kind: 'TRIP' }).select('itemId').lean() : Promise.resolve([]),
  ]);
  const savedSet = new Set(saved.map((s) => String(s.itemId)));
  return {
    items: items.map((t) =>
      toTripDTO(t, { creatorLevel: 'preview', ...(viewerId ? { saved: savedSet.has(String(t._id)) } : {}) }),
    ),
    meta: pageMeta(q.page, q.limit, total),
  };
}

const TRANSITIONS: Record<TripStatus, TripStatus[]> = {
  DRAFT: ['OPEN', 'CANCELLED'],
  OPEN: ['DRAFT', 'FULL', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  FULL: ['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export async function updateTrip(tripId: string, userId: string, input: TripUpdateInput): Promise<TripDTO> {
  const { trip } = await requireOwner(tripId, userId);
  const set: Record<string, unknown> = {};
  const changed: string[] = [];

  if (input.status && input.status !== trip.status) {
    if (!TRANSITIONS[trip.status as TripStatus].includes(input.status)) {
      throw conflict(
        `A trip that is ${trip.status.toLowerCase().replace('_', ' ')} cannot be changed to ${input.status.toLowerCase().replace('_', ' ')}.`,
        'INVALID_STATUS_TRANSITION',
      );
    }
    set.status = input.status;
    changed.push('status');
  } else if (trip.status === 'CANCELLED' || trip.status === 'COMPLETED') {
    throw conflict('This trip is closed and can no longer be edited.', 'TRIP_CLOSED');
  }

  const start = input.startDate ? parseISODate(input.startDate) : new Date(trip.startDate);
  const end = input.endDate ? parseISODate(input.endDate) : new Date(trip.endDate);
  if (end < start) throw badRequest('End date cannot be before the start date');
  const placeChanged =
    (input.destination !== undefined && input.destination !== trip.destination) ||
    (input.country !== undefined && input.country !== trip.country) ||
    (input.destinationId !== undefined && String(input.destinationId ?? '') !== String(trip.destinationRef ?? ''));
  const datesChanged =
    start.getTime() !== new Date(trip.startDate).getTime() || end.getTime() !== new Date(trip.endDate).getTime();

  if ((placeChanged || datesChanged) && (await MatchRequest.exists({ trip: tripId, open: true }))) {
    throw conflict(
      'This trip has an active Unknown Duo request. Cancel the request before changing its destination or dates.',
      'TRIP_HAS_ACTIVE_REQUEST',
    );
  }
  if (placeChanged) {
    const place = await resolveDestination(
      input.destination ?? trip.destination,
      input.country ?? trip.country,
      input.destinationId,
    );
    Object.assign(set, {
      destination: place.destination,
      country: place.country,
      destinationKey: place.destinationKey,
      destinationRef: place.destinationRef,
      imageUrl: place.imageUrl,
    });
    changed.push('destination');
  }
  if (datesChanged) {
    set.startDate = start;
    set.endDate = end;
    changed.push('dates');
  }
  if (input.maxTravelers !== undefined && input.maxTravelers !== trip.maxTravelers) {
    if (trip.type === 'SOLO' && input.maxTravelers !== 1) throw badRequest('Solo trips have exactly one traveller');
    if (trip.type === 'UNKNOWN_DUO' && input.maxTravelers !== 2)
      throw badRequest('Unknown Duo trips are for exactly two travellers');
    if (trip.type === 'GROUP' && input.maxTravelers < 2)
      throw badRequest('Group trips need room for at least two travellers');
    if (input.maxTravelers < trip.memberCount)
      throw conflict('The trip already has more members than that limit.', 'CAPACITY_BELOW_MEMBERS');
    set.maxTravelers = input.maxTravelers;
    changed.push('group size');
  }
  if (input.visibility !== undefined && input.visibility !== trip.visibility) {
    if (trip.type === 'UNKNOWN_DUO' && input.visibility === 'PUBLIC')
      throw badRequest('Unknown Duo trips are always private');
    set.visibility = input.visibility;
    changed.push('visibility');
  }
  for (const key of [
    'title',
    'description',
    'budgetMinor',
    'currency',
    'travelStyle',
    'interests',
    'accommodation',
  ] as const) {
    if (input[key] !== undefined && JSON.stringify(input[key]) !== JSON.stringify(trip[key])) {
      set[key] = input[key];
      changed.push(key === 'budgetMinor' ? 'budget' : key === 'travelStyle' ? 'travel style' : key);
    }
  }
  if (!changed.length) return getTrip(tripId, userId);

  await Trip.updateOne({ _id: tripId }, { $set: set });
  const summary = set.status === 'CANCELLED' ? 'Cancelled the trip' : `Updated ${changed.join(', ')}`;
  await logActivity(tripId, userId, 'TRIP', set.status === 'CANCELLED' ? 'cancelled' : 'updated', summary, { changed });
  await notifyMembers(
    tripId,
    userId,
    'TRIP_UPDATE',
    set.status === 'CANCELLED' ? `Trip cancelled: ${trip.title}` : `Trip updated: ${trip.title}`,
    summary,
    `/trips/${tripId}`,
  );
  return getTrip(tripId, userId);
}

export async function deleteTrip(tripId: string, userId: string): Promise<void> {
  const { trip } = await requireOwner(tripId, userId);
  if (await MatchRequest.exists({ trip: tripId, open: true })) {
    throw conflict('Cancel the Unknown Duo request linked to this trip before deleting it.', 'TRIP_HAS_ACTIVE_REQUEST');
  }
  if (trip.match && trip.status !== 'CANCELLED' && trip.status !== 'COMPLETED') {
    throw conflict('This trip belongs to an active match. Unmatch first, then delete it.', 'TRIP_HAS_ACTIVE_MATCH');
  }
  await notifyMembers(
    tripId,
    userId,
    'TRIP_UPDATE',
    `Trip deleted: ${trip.title}`,
    'The owner deleted this trip.',
    '/trips',
  );
  await withTransaction(async (session) => {
    // Children first, so a failure part-way never leaves orphans pointing at a missing trip.
    await ItineraryItem.deleteMany({ trip: tripId }, { session });
    await Expense.deleteMany({ trip: tripId }, { session });
    await Settlement.deleteMany({ trip: tripId }, { session });
    await TripActivity.deleteMany({ trip: tripId }, { session });
    await SavedItem.deleteMany({ kind: 'TRIP', itemId: tripId }, { session });
    await TripMembership.deleteMany({ trip: tripId }, { session });
    await Trip.deleteOne({ _id: tripId }, { session });
  });
}

export async function duplicateTrip(tripId: string, userId: string): Promise<TripDTO> {
  const { trip } = await requireMember(tripId, userId);
  const copy = await withTransaction(async (session) => {
    const created = await createTripRecord(
      userId,
      {
        title: `${trip.title} (copy)`.slice(0, 100),
        description: trip.description,
        destination: trip.destination,
        country: trip.country,
        destinationKey: trip.destinationKey,
        destinationRef: trip.destinationRef,
        imageUrl: trip.imageUrl,
        startDate: trip.startDate,
        endDate: trip.endDate,
        budgetMinor: trip.budgetMinor,
        currency: trip.currency,
        // A copied duo trip becomes an ordinary solo plan; it is not attached to any match.
        maxTravelers: trip.type === 'GROUP' ? trip.maxTravelers : 1,
        type: trip.type === 'GROUP' ? 'GROUP' : 'SOLO',
        status: 'DRAFT',
        visibility: 'PRIVATE',
        travelStyle: trip.travelStyle,
        interests: trip.interests,
        accommodation: trip.accommodation,
      },
      session,
    );
    const items = await ItineraryItem.find({ trip: tripId }).lean();
    if (items.length) {
      await ItineraryItem.insertMany(
        items.map(({ _id, createdAt, updatedAt, ...rest }) => ({
          ...rest,
          trip: created._id,
          createdBy: userId,
          updatedBy: null,
          version: 0,
        })),
        { session },
      );
    }
    return created;
  });
  await logActivity(String(copy._id), userId, 'TRIP', 'created', `Duplicated from "${trip.title}"`);
  return getTrip(String(copy._id), userId);
}

/* ------------------------------------------------------------- memberships */

/**
 * Invite by email. The response is identical whether or not the email belongs
 * to an account, so invitations cannot be used to discover who is registered.
 */
export async function inviteMember(tripId: string, ownerId: string, email: string): Promise<void> {
  const { trip } = await requireOwner(tripId, ownerId);
  if (trip.type !== 'GROUP') throw badRequest('Only group trips can have invited members.', 'NOT_A_GROUP_TRIP');
  if (['CANCELLED', 'COMPLETED'].includes(trip.status)) throw conflict('This trip is closed.', 'TRIP_CLOSED');
  const occupied = await TripMembership.countDocuments({ trip: tripId, status: { $in: ['ACTIVE', 'INVITED'] } });
  if (occupied >= trip.maxTravelers)
    throw conflict(
      'This trip has no free places. Increase the group size or remove a pending invitation.',
      'TRIP_FULL',
    );

  const invitee = await User.findOne({ email, status: 'ACTIVE' }).select('_id').lean();
  if (!invitee) return;
  const inviteeId = String(invitee._id);
  if (inviteeId === ownerId) throw badRequest('You are already on this trip.', 'ALREADY_MEMBER');
  if (await isBlockedEitherWay(ownerId, inviteeId)) return;

  const existing = await TripMembership.findOne({ trip: tripId, user: inviteeId });
  if (existing?.status === 'ACTIVE') throw conflict('That person is already a member of this trip.', 'ALREADY_MEMBER');
  if (existing?.status === 'INVITED') return;
  if (existing) {
    existing.status = 'INVITED';
    existing.role = 'MEMBER';
    existing.invitedBy = oid(ownerId);
    existing.joinedAt = null;
    await existing.save();
  } else {
    await TripMembership.create({
      trip: tripId,
      user: inviteeId,
      role: 'MEMBER',
      status: 'INVITED',
      invitedBy: ownerId,
    });
  }
  await logActivity(tripId, ownerId, 'MEMBERS', 'invited', 'Sent an invitation');
  await notify({
    recipient: inviteeId,
    type: 'TRIP_INVITATION',
    title: `You're invited: ${trip.title}`,
    body: `${toPublicUser(trip.creator, 'limited').name} invited you to a trip to ${trip.destination}.`,
    link: `/trips/${tripId}`,
  });
}

export async function respondToInvitation(tripId: string, userId: string, accept: boolean): Promise<TripDTO | null> {
  const membership = await TripMembership.findOne({ trip: tripId, user: userId, status: 'INVITED' });
  if (!membership) throw notFound('Invitation');
  if (!accept) {
    membership.status = 'DECLINED';
    await membership.save();
    return null;
  }
  // Take a seat atomically: two people accepting the last place cannot both succeed.
  const trip = await Trip.findOneAndUpdate(
    { _id: tripId, status: { $in: ['DRAFT', 'OPEN'] }, $expr: { $lt: ['$memberCount', '$maxTravelers'] } },
    [
      { $set: { memberCount: { $add: ['$memberCount', 1] } } },
      {
        $set: {
          status: {
            $cond: [
              { $and: [{ $gte: ['$memberCount', '$maxTravelers'] }, { $eq: ['$status', 'OPEN'] }] },
              'FULL',
              '$status',
            ],
          },
          updatedAt: '$$NOW',
        },
      },
    ],
    { new: true },
  );
  if (!trip) throw conflict('This trip is full or no longer accepting members.', 'TRIP_FULL');
  const joined = await TripMembership.updateOne(
    { _id: membership._id, status: 'INVITED' },
    { $set: { status: 'ACTIVE', joinedAt: new Date() } },
  );
  if (!joined.modifiedCount) {
    await releaseSeat(tripId);
    throw conflict('This invitation is no longer valid.', 'INVITATION_INVALID');
  }
  await logActivity(tripId, userId, 'MEMBERS', 'joined', 'Joined the trip');
  await notifyMembers(
    tripId,
    userId,
    'TRIP_UPDATE',
    `New member on ${trip.title}`,
    'Someone accepted their invitation.',
    `/trips/${tripId}`,
  );
  return getTrip(tripId, userId);
}

async function releaseSeat(tripId: string) {
  await Trip.updateOne({ _id: tripId, memberCount: { $gt: 0 } }, [
    { $set: { memberCount: { $subtract: ['$memberCount', 1] } } },
    { $set: { status: { $cond: [{ $eq: ['$status', 'FULL'] }, 'OPEN', '$status'] }, updatedAt: '$$NOW' } },
  ]);
}

export async function removeMember(tripId: string, ownerId: string, memberUserId: string): Promise<void> {
  const { trip } = await requireOwner(tripId, ownerId);
  if (memberUserId === ownerId)
    throw badRequest('The owner cannot be removed from their own trip.', 'CANNOT_REMOVE_OWNER');
  if (trip.match) throw badRequest('Use "Unmatch" to end an Unknown Duo trip.', 'USE_UNMATCH');
  const membership = await TripMembership.findOneAndUpdate(
    { trip: tripId, user: memberUserId, status: { $in: ['ACTIVE', 'INVITED'] } },
    { $set: { status: 'REMOVED' } },
  );
  if (!membership) throw notFound('Member');
  if (membership.status === 'ACTIVE') await releaseSeat(tripId);
  await logActivity(
    tripId,
    ownerId,
    'MEMBERS',
    'removed',
    membership.status === 'ACTIVE' ? 'Removed a member' : 'Cancelled an invitation',
  );
  if (membership.status === 'ACTIVE') {
    await notify({
      recipient: memberUserId,
      type: 'TRIP_UPDATE',
      title: `You were removed from ${trip.title}`,
      body: 'The trip owner removed you from this trip.',
      link: '/trips',
    });
  }
}

export async function leaveTrip(tripId: string, userId: string): Promise<void> {
  const access = await requireMember(tripId, userId);
  if (access.isOwner)
    throw badRequest('Owners cannot leave their own trip. Cancel or delete it instead.', 'OWNER_CANNOT_LEAVE');
  if (access.trip.match) throw badRequest('Use "Unmatch" to leave an Unknown Duo trip.', 'USE_UNMATCH');
  const res = await TripMembership.updateOne(
    { trip: tripId, user: userId, status: 'ACTIVE' },
    { $set: { status: 'LEFT' } },
  );
  if (!res.modifiedCount) return;
  await releaseSeat(tripId);
  await logActivity(tripId, userId, 'MEMBERS', 'left', 'Left the trip');
  await notifyMembers(
    tripId,
    userId,
    'TRIP_UPDATE',
    `A member left ${access.trip.title}`,
    'Someone left the trip.',
    `/trips/${tripId}`,
  );
}

export async function getTripActivity(
  tripId: string,
  userId: string,
  area: string | undefined,
  limit = 40,
): Promise<TripActivityDTO[]> {
  await requireMember(tripId, userId);
  const rows = await TripActivity.find({ trip: tripId, ...(area ? { area } : {}) })
    .populate({ path: 'actor', select: PUBLIC_USER_FIELDS })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
  return rows.map((r) => ({
    id: String(r._id),
    actor: toPublicUser(r.actor, 'limited'),
    action: `${r.area}:${r.action}`,
    summary: r.summary,
    createdAt: new Date(r.createdAt).toISOString(),
  }));
}

/* ------------------------------------------------------------------- saved */

export async function saveItem(userId: string, kind: 'TRIP' | 'DESTINATION', itemId: string): Promise<void> {
  if (kind === 'TRIP') await getTripAccess(itemId, userId);
  else if (!(await Destination.exists({ _id: itemId }))) throw notFound('Destination');
  await SavedItem.updateOne(
    { user: userId, kind, itemId },
    { $setOnInsert: { user: userId, kind, itemId } },
    { upsert: true },
  );
}

export async function unsaveItem(userId: string, kind: 'TRIP' | 'DESTINATION', itemId: string): Promise<void> {
  await SavedItem.deleteOne({ user: userId, kind, itemId });
}

export async function listSavedTrips(userId: string): Promise<TripDTO[]> {
  const saved = await SavedItem.find({ user: userId, kind: 'TRIP' }).sort({ createdAt: -1 }).limit(100).lean();
  const [trips, memberships, blocked] = await Promise.all([
    Trip.find({ _id: { $in: saved.map((s) => s.itemId) } })
      .populate(populateCreator)
      .lean(),
    TripMembership.find({ user: userId, status: 'ACTIVE', trip: { $in: saved.map((s) => s.itemId) } }).lean(),
    blockedUserIds(userId),
  ]);
  const member = new Map(memberships.map((m) => [String(m.trip), m]));
  const byId = new Map(trips.map((t) => [String(t._id), t]));
  return saved
    .map((s) => byId.get(String(s.itemId)))
    .filter((t): t is NonNullable<typeof t> => {
      if (!t) return false;
      if (member.has(String(t._id))) return true;
      // A saved trip that has since gone private/hidden silently drops out of the list.
      return (
        t.visibility === 'PUBLIC' &&
        t.status !== 'DRAFT' &&
        !t.moderation?.hidden &&
        !blocked.includes(String((t.creator as Lean)?._id))
      );
    })
    .map((t) => toTripDTO(t, { membership: member.get(String(t._id)) ?? null, saved: true }));
}
