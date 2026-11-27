import mongoose from 'mongoose';
import {
  MATCH_OPEN_STATUSES,
  addDays,
  inclusiveDays,
  parseISODate,
  toISODate,
  type CandidateDTO,
  type Compatibility,
  type CurrencyCode,
  type Decision,
  type Interest,
  type MatchDTO,
  type MatchRequestCreateInput,
  type MatchRequestDTO,
  type MatchStatus,
} from '@wandermatch/shared';
import { withTransaction } from '../../config/db';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { matchingConfig } from '../../config/matching';
import { Match, MatchRequest, Message, Trip, TripMembership, User } from '../../models';
import { closeMatchRoom, emitToUser } from '../../sockets/hub';
import { type AppError, badRequest, conflict, forbidden, notFound, pageMeta } from '../../utils/http';
import { notify } from '../notification.service';
import { createTripRecord, logActivity, resolveDestination } from '../trip.service';
import { PUBLIC_USER_FIELDS, blockedUserIds, pairKey, toPublicUser } from '../user.service';
import { computeCompatibility, ratesFromEnv, type CompatibilityResult, type Scorable } from './score';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lean = any;
const oid = (id: unknown) => new mongoose.Types.ObjectId(String(id));
const rates = ratesFromEnv(env.EXCHANGE_RATES_JSON);
const MAX_OPEN_REQUESTS = 5;
const CANDIDATE_SCAN_LIMIT = 300;

/* ------------------------------------------------------------- serialisers */

export function toRequestDTO(r: Lean): MatchRequestDTO {
  return {
    id: String(r._id),
    tripId: String(r.trip),
    destination: r.destination,
    country: r.country,
    startDate: toISODate(r.startDate),
    endDate: toISODate(r.endDate),
    days: inclusiveDays(r.startDate, r.endDate),
    budgetMinMinor: r.budgetMinMinor,
    budgetMaxMinor: r.budgetMaxMinor,
    currency: r.currency as CurrencyCode,
    interests: r.interests as Interest[],
    travelStyle: r.travelStyle,
    accommodation: r.accommodation,
    note: r.note ?? '',
    minOverlapDays: r.minOverlapDays,
    discoverable: r.discoverable,
    status: r.status,
    expiresAt: new Date(r.expiresAt).toISOString(),
    createdAt: new Date(r.createdAt).toISOString(),
    activeMatchId: r.activeMatch ? String(r.activeMatch) : null,
  };
}

/** The approved slice of someone else's request. No trip id, no expiry, no internal ids beyond the request. */
function toPartnerRequest(r: Lean): Omit<CandidateDTO, 'compatibility' | 'traveller'> {
  return {
    requestId: String(r._id),
    destination: r.destination,
    country: r.country,
    startDate: toISODate(r.startDate),
    endDate: toISODate(r.endDate),
    budgetMinMinor: r.budgetMinMinor,
    budgetMaxMinor: r.budgetMaxMinor,
    currency: r.currency as CurrencyCode,
    interests: r.interests as Interest[],
    travelStyle: r.travelStyle,
    accommodation: r.accommodation,
    note: r.note ?? '',
  };
}

const toScorable = (r: Lean): Scorable => ({
  destinationKey: r.destinationKey,
  regionKey: r.regionKey ?? null,
  location: r.location?.lat != null ? { lat: r.location.lat, lng: r.location.lng } : null,
  startDate: new Date(r.startDate),
  endDate: new Date(r.endDate),
  minOverlapDays: r.minOverlapDays ?? 1,
  budgetMinMinor: r.budgetMinMinor,
  budgetMaxMinor: r.budgetMaxMinor,
  currency: r.currency,
  interests: r.interests ?? [],
  travelStyle: r.travelStyle,
});

const publicCompatibility = (c: Compatibility): Compatibility => ({
  score: c.score,
  breakdown: c.breakdown,
  explanations: c.explanations,
  overlapDays: c.overlapDays,
  sharedInterests: c.sharedInterests,
});

function toMatchDTO(
  match: Lean,
  viewerId: string,
  requests: Map<string, Lean>,
  users: Map<string, Lean>,
  unreadCount?: number,
): MatchDTO {
  const mine = match.participants.find((p: Lean) => String(p.user) === viewerId);
  const theirs = match.participants.find((p: Lean) => String(p.user) !== viewerId);
  const mutual = match.status === 'MUTUALLY_ACCEPTED' || match.status === 'COMPLETED';
  return {
    id: String(match._id),
    status: match.status as MatchStatus,
    myDecision: mine.decision as Decision,
    partnerDecision: theirs.decision as Decision,
    partnerHasDecided: theirs.decision !== 'PENDING',
    // Full name only once both people have said yes.
    partner: toPublicUser(users.get(String(theirs.user)), mutual ? 'full' : 'preview'),
    myRequest: toRequestDTO(requests.get(String(mine.request))),
    partnerRequest: toPartnerRequest(requests.get(String(theirs.request))),
    compatibility: {
      score: match.score,
      breakdown: match.breakdown,
      explanations: match.explanations,
      overlapDays: match.overlapDays,
      sharedInterests: match.sharedInterests,
    },
    chatUnlocked: match.status === 'MUTUALLY_ACCEPTED',
    sharedTripId: mutual && match.sharedTrip ? String(match.sharedTrip) : null,
    expiresAt: new Date(match.expiresAt).toISOString(),
    createdAt: new Date(match.createdAt).toISOString(),
    updatedAt: new Date(match.updatedAt).toISOString(),
    closedReason: match.closedReason ?? null,
    history: (match.history ?? []).map((h: Lean) => ({
      status: h.status,
      at: new Date(h.at).toISOString(),
      note: h.note ?? '',
    })),
    ...(unreadCount !== undefined ? { unreadCount } : {}),
  };
}

async function hydrateMatches(matches: Lean[], viewerId: string): Promise<MatchDTO[]> {
  if (!matches.length) return [];
  const requestIds = matches.flatMap((m) => m.participants.map((p: Lean) => p.request));
  const userIds = matches.flatMap((m) => m.participants.map((p: Lean) => p.user));
  const [requests, users, unread] = await Promise.all([
    MatchRequest.find({ _id: { $in: requestIds } }).lean(),
    User.find({ _id: { $in: userIds } })
      .select(PUBLIC_USER_FIELDS)
      .lean(),
    Message.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([
      { $match: { match: { $in: matches.map((m) => m._id) }, sender: { $ne: oid(viewerId) }, readAt: null } },
      { $group: { _id: '$match', n: { $sum: 1 } } },
    ]),
  ]);
  const reqMap = new Map(requests.map((r) => [String(r._id), r]));
  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const unreadMap = new Map(unread.map((u) => [String(u._id), u.n]));
  return matches.map((m) => toMatchDTO(m, viewerId, reqMap, userMap, unreadMap.get(String(m._id)) ?? 0));
}

/* ----------------------------------------------------------------- requests */

export async function createRequest(
  userId: string,
  input: MatchRequestCreateInput,
): Promise<{ request: MatchRequestDTO; match: MatchDTO | null }> {
  const openCount = await MatchRequest.countDocuments({ user: userId, open: true });
  if (openCount >= MAX_OPEN_REQUESTS) {
    throw conflict(
      `You can have at most ${MAX_OPEN_REQUESTS} active Unknown Duo requests. Cancel one to create another.`,
      'TOO_MANY_REQUESTS',
    );
  }

  let trip: Lean = null;
  let startDate = parseISODate(input.startDate);
  let endDate = parseISODate(input.endDate);
  let place;
  if (input.tripId) {
    trip = await Trip.findOne({ _id: input.tripId, creator: userId }).lean();
    if (!trip) throw notFound('Trip');
    if (trip.type === 'GROUP')
      throw badRequest(
        'Group trips cannot be used for Unknown Duo. Choose a solo trip or start a new one.',
        'TRIP_NOT_ELIGIBLE',
      );
    if (trip.match) throw badRequest('That trip already belongs to a match.', 'TRIP_NOT_ELIGIBLE');
    if (!['DRAFT', 'OPEN'].includes(trip.status))
      throw badRequest('Only draft or open trips can be offered for Unknown Duo.', 'TRIP_NOT_ELIGIBLE');
    // The request mirrors its trip: destination and dates always come from the trip itself.
    startDate = new Date(trip.startDate);
    endDate = new Date(trip.endDate);
    place = await resolveDestination(
      trip.destination,
      trip.country,
      trip.destinationRef ? String(trip.destinationRef) : null,
    );
  } else {
    place = await resolveDestination(input.destination, input.country, input.destinationId);
  }
  if (endDate.getTime() < Date.now() - 86_400_000)
    throw badRequest('Trip dates must be in the future.', 'DATES_IN_PAST');

  const overlapping = { startDate: { $lte: endDate }, endDate: { $gte: startDate } };
  if (await MatchRequest.exists({ user: userId, status: 'MATCHED', ...overlapping })) {
    throw conflict(
      'You already have a confirmed travel partner for dates that overlap this trip.',
      'ALREADY_MATCHED_FOR_DATES',
    );
  }
  if (await MatchRequest.exists({ user: userId, open: true, destinationKey: place.destinationKey, ...overlapping })) {
    throw conflict('You already have an active request for this destination and these dates.', 'DUPLICATE_REQUEST');
  }

  const expiresAt = new Date(
    Math.min(addDays(new Date(), input.expiresInDays).getTime(), addDays(endDate, 1).getTime()),
  );
  let request: Lean;
  try {
    request = await withTransaction(async (session) => {
      if (!trip) {
        trip = await createTripRecord(
          userId,
          {
            title: `${place.destination} — Unknown Duo`,
            description: input.note,
            destination: place.destination,
            country: place.country,
            destinationKey: place.destinationKey,
            destinationRef: place.destinationRef,
            imageUrl: place.imageUrl,
            startDate,
            endDate,
            budgetMinor: input.budgetMaxMinor,
            currency: input.currency,
            maxTravelers: 2,
            type: 'UNKNOWN_DUO',
            status: 'OPEN',
            visibility: 'PRIVATE',
            travelStyle: input.travelStyle,
            interests: input.interests,
            accommodation: input.accommodation,
          },
          session,
        );
      } else {
        await Trip.updateOne(
          { _id: trip._id },
          { $set: { type: 'UNKNOWN_DUO', maxTravelers: 2, visibility: 'PRIVATE', status: 'OPEN' } },
          { session },
        );
      }
      const [created] = await MatchRequest.create(
        [
          {
            user: userId,
            trip: trip._id,
            destination: place.destination,
            country: place.country,
            destinationKey: place.destinationKey,
            destinationRef: place.destinationRef,
            regionKey: place.regionKey,
            location: place.location,
            startDate,
            endDate,
            budgetMinMinor: input.budgetMinMinor,
            budgetMaxMinor: input.budgetMaxMinor,
            currency: input.currency,
            interests: input.interests,
            travelStyle: input.travelStyle,
            accommodation: input.accommodation,
            note: input.note,
            minOverlapDays: input.minOverlapDays,
            discoverable: input.discoverable,
            status: 'SEARCHING',
            open: true,
            expiresAt,
          },
        ],
        { session },
      );
      return created!.toObject();
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000)
      throw conflict('That trip already has an active Unknown Duo request.', 'DUPLICATE_REQUEST');
    throw err;
  }

  const match = await runMatching(String(request._id));
  const fresh = await MatchRequest.findById(request._id).lean();
  return { request: toRequestDTO(fresh), match: match ? await getMatch(String(match._id), userId) : null };
}

export async function listMyRequests(userId: string): Promise<MatchRequestDTO[]> {
  const rows = await MatchRequest.find({ user: userId }).sort({ open: -1, createdAt: -1 }).limit(50).lean();
  return rows.map(toRequestDTO);
}

async function ownRequest(requestId: string, userId: string): Promise<Lean> {
  // Scoping by user means someone else's request id simply does not exist for the caller.
  const request = await MatchRequest.findOne({ _id: requestId, user: userId }).lean();
  if (!request) throw notFound('Matching request');
  return request;
}

export async function getRequest(requestId: string, userId: string): Promise<MatchRequestDTO> {
  return toRequestDTO(await ownRequest(requestId, userId));
}

export async function cancelRequest(requestId: string, userId: string): Promise<MatchRequestDTO> {
  const request = await ownRequest(requestId, userId);
  if (!request.open) throw conflict('This request is already closed.', 'REQUEST_CLOSED');
  if (request.activeMatch) {
    await closeActiveMatch(String(request.activeMatch), {
      status: 'CANCELLED',
      reason: 'REQUEST_CANCELLED',
      by: userId,
      note: 'A traveller withdrew their request',
      skipRematchFor: [requestId],
    });
  }
  const updated = await MatchRequest.findOneAndUpdate(
    { _id: requestId, user: userId, open: true },
    { $set: { status: 'CANCELLED', open: false, activeMatch: null } },
    { new: true },
  ).lean();
  return toRequestDTO(updated ?? (await ownRequest(requestId, userId)));
}

/* ---------------------------------------------------------------- candidates */

interface Ranked {
  request: Lean;
  user: Lean;
  compatibility: CompatibilityResult;
}

/**
 * Finds, filters and ranks compatible requests for `request`.
 *
 * Hard filters (never proposed, never shown):
 *   self · blocked either way · non-searching / expired requests · suspended,
 *   deleted or unverified accounts · no date overlap · different place ·
 *   pairs with an active match · pairs inside the re-match cooldown ·
 *   travellers already confirmed with someone else for overlapping dates.
 * `preview` additionally honours each traveller's "discoverable" switches.
 */
export async function rankCandidates(request: Lean, opts: { preview?: boolean } = {}): Promise<Ranked[]> {
  const me = String(request.user);
  const now = new Date();
  const blocked = await blockedUserIds(me);

  const place: Record<string, unknown>[] = [{ destinationKey: request.destinationKey }];
  if (request.regionKey) place.push({ regionKey: request.regionKey });
  if (request.location?.lat != null) {
    // Cheap bounding box (~1.5° ≈ 165 km); the exact distance is checked by the scorer.
    place.push({
      'location.lat': { $gte: request.location.lat - 1.5, $lte: request.location.lat + 1.5 },
      'location.lng': { $gte: request.location.lng - 1.5, $lte: request.location.lng + 1.5 },
    });
  }

  const candidates = await MatchRequest.find({
    _id: { $ne: request._id },
    status: 'SEARCHING',
    user: { $nin: [oid(me), ...blocked.map(oid)] },
    expiresAt: { $gt: now },
    startDate: { $lte: request.endDate },
    endDate: { $gte: request.startDate },
    $or: place,
    ...(opts.preview ? { discoverable: true } : {}),
  })
    .sort({ createdAt: 1 })
    .limit(CANDIDATE_SCAN_LIMIT)
    .lean();
  if (!candidates.length) return [];

  const userIds = [...new Set(candidates.map((c) => String(c.user)))];
  const pairKeys = userIds.map((u) => pairKey(me, u));
  const cooldownStart = new Date(now.getTime() - matchingConfig.rematchCooldownDays * 86_400_000);
  const [users, excludedPairs, alreadyMatched] = await Promise.all([
    User.find({
      _id: { $in: userIds },
      status: 'ACTIVE',
      emailVerified: true,
      ...(opts.preview ? { 'privacy.discoverable': { $ne: false } } : {}),
    })
      .select(PUBLIC_USER_FIELDS)
      .lean(),
    Match.find({
      userPairKey: { $in: pairKeys },
      $or: [
        { active: true },
        { status: { $in: ['REJECTED', 'EXPIRED', 'CANCELLED'] }, updatedAt: { $gt: cooldownStart } },
      ],
    })
      .select('userPairKey')
      .lean(),
    MatchRequest.find({
      user: { $in: userIds },
      status: 'MATCHED',
      startDate: { $lte: request.endDate },
      endDate: { $gte: request.startDate },
    })
      .select('user')
      .lean(),
  ]);
  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const excluded = new Set(excludedPairs.map((m) => m.userPairKey));
  const taken = new Set(alreadyMatched.map((r) => String(r.user)));

  const self = toScorable(request);
  const ranked: Ranked[] = [];
  for (const candidate of candidates) {
    const userId = String(candidate.user);
    const user = userMap.get(userId);
    if (!user || taken.has(userId) || excluded.has(pairKey(me, userId))) continue;
    const compatibility = computeCompatibility(self, toScorable(candidate), rates);
    if (!compatibility.eligible || compatibility.score < matchingConfig.minScore) continue;
    ranked.push({ request: candidate, user, compatibility });
  }
  // Highest score first; ties go to whoever has been waiting longest, then by id for determinism.
  ranked.sort(
    (a, b) =>
      b.compatibility.score - a.compatibility.score ||
      new Date(a.request.createdAt).getTime() - new Date(b.request.createdAt).getTime() ||
      String(a.request._id).localeCompare(String(b.request._id)),
  );
  return ranked;
}

export async function getCandidates(requestId: string, userId: string): Promise<CandidateDTO[]> {
  const request = await ownRequest(requestId, userId);
  if (!['SEARCHING', 'PROPOSED'].includes(request.status)) return [];
  const ranked = await rankCandidates(request, { preview: true });
  return ranked.slice(0, 20).map((r) => ({
    ...toPartnerRequest(r.request),
    traveller: toPublicUser(r.user, 'preview'),
    compatibility: publicCompatibility(r.compatibility),
  }));
}

/* ----------------------------------------------------------------- proposing */

const reserve = (id: string) =>
  MatchRequest.findOneAndUpdate(
    { _id: id, status: 'SEARCHING', expiresAt: { $gt: new Date() } },
    { $set: { status: 'PROPOSED' } },
  ).lean();
const release = (id: string) =>
  MatchRequest.updateOne({ _id: id, status: 'PROPOSED', activeMatch: null }, { $set: { status: 'SEARCHING' } });

/**
 * Creates a proposal between two SEARCHING requests.
 *
 * Concurrency: each request is "reserved" with an atomic SEARCHING → PROPOSED
 * compare-and-set, always in ascending id order so two engines working on the
 * same pair cannot deadlock or both back off. The unique partial indexes on
 * Match.pairKey / Match.userPairKey are the final guard against duplicates.
 */
async function tryPropose(
  self: Lean,
  other: Lean,
  compatibility: CompatibilityResult,
): Promise<Lean | 'self-unavailable' | null> {
  const selfId = String(self._id);
  const otherId = String(other._id);
  const [first, second] = [selfId, otherId].sort() as [string, string];

  if (!(await reserve(first))) return first === selfId ? 'self-unavailable' : null;
  if (!(await reserve(second))) {
    await release(first);
    return second === selfId ? 'self-unavailable' : null;
  }

  const now = new Date();
  const participants = [self, other]
    .sort((a, b) => String(a.user).localeCompare(String(b.user)))
    .map((r) => ({ user: r.user, request: r._id, decision: 'PENDING', decidedAt: null }));
  let match;
  try {
    match = await Match.create({
      pairKey: pairKey(selfId, otherId),
      userPairKey: pairKey(String(self.user), String(other.user)),
      participants,
      score: compatibility.score,
      breakdown: compatibility.breakdown,
      explanations: compatibility.explanations,
      overlapDays: compatibility.overlapDays,
      sharedInterests: compatibility.sharedInterests,
      status: 'PENDING_ACCEPTANCE',
      active: true,
      expiresAt: new Date(now.getTime() + matchingConfig.proposalExpiryHours * 3_600_000),
      history: [{ status: 'PENDING_ACCEPTANCE', at: now, note: 'Proposal created', by: null }],
    });
  } catch (err) {
    await Promise.all([release(first), release(second)]);
    if ((err as { code?: number }).code === 11000) return null; // an active match for this pair already exists
    throw err;
  }
  await MatchRequest.updateMany(
    { _id: { $in: [self._id, other._id] }, status: 'PROPOSED' },
    { $set: { activeMatch: match._id } },
  );

  const id = String(match._id);
  await Promise.all(
    [self, other].map((r) =>
      notify({
        recipient: String(r.user),
        type: 'MATCH_PROPOSAL',
        title: 'New Unknown Duo proposal',
        body: `We found a ${compatibility.score}% compatible traveller for ${r.destination}. Review the match and decide before it expires.`,
        link: `/matches/${id}`,
        dedupeKey: `match:${id}:proposal`,
      }),
    ),
  );
  return match.toObject();
}

/** Looks for the best available partner for one request and proposes it. Safe to call repeatedly. */
export async function runMatching(requestId: string): Promise<Lean | null> {
  const request = await MatchRequest.findOne({
    _id: requestId,
    status: 'SEARCHING',
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!request) return null;
  const owner = await User.findById(request.user).select('status emailVerified').lean();
  if (!owner || owner.status !== 'ACTIVE' || !owner.emailVerified) return null;

  const ranked = await rankCandidates(request);
  for (const candidate of ranked) {
    const result = await tryPropose(request, candidate.request, candidate.compatibility);
    if (result === 'self-unavailable') return null;
    if (result) return result;
  }
  return null;
}

async function rematch(requestIds: string[]) {
  for (const id of requestIds) {
    try {
      await runMatching(id);
    } catch (err) {
      logger.error({ err, requestId: id }, 'Re-matching failed');
    }
  }
}

/* ----------------------------------------------------------------- lifecycle */

const historyStage = (status: string | Record<string, unknown>, note: string, by: string | null) => ({
  $set: {
    history: { $concatArrays: ['$history', [{ status, at: '$$NOW', note, by: by ? oid(by) : null }]] },
    updatedAt: '$$NOW',
  },
});

/** Puts both requests back in the pool (or expires them) after a match closes. */
async function releaseRequests(match: Lean): Promise<string[]> {
  const ids = match.participants.map((p: Lean) => p.request);
  await MatchRequest.updateMany(
    { _id: { $in: ids }, activeMatch: match._id, status: { $in: ['PROPOSED', 'MATCHED'] } },
    [
      {
        $set: {
          status: { $cond: [{ $lte: ['$expiresAt', '$$NOW'] }, 'EXPIRED', 'SEARCHING'] },
          open: { $cond: [{ $lte: ['$expiresAt', '$$NOW'] }, false, true] },
          activeMatch: null,
          updatedAt: '$$NOW',
        },
      },
    ],
  );
  return ids.map(String);
}

interface CloseOptions {
  status: 'REJECTED' | 'EXPIRED' | 'CANCELLED' | 'COMPLETED';
  reason: string;
  note: string;
  by?: string | null;
  /** Extra conditions the match must satisfy for this close to apply. */
  filter?: Record<string, unknown>;
  /** Extra pipeline stages (e.g. recording the rejecting participant's decision). */
  stages?: Record<string, unknown>[];
  skipRematchFor?: string[];
}

/**
 * The single place a match leaves an active state. The compare-and-set on
 * `active: true` means that of several simultaneous closes/accepts exactly one
 * wins; the losers see `null` and report the current state instead.
 */
export async function closeActiveMatch(matchId: string, opts: CloseOptions): Promise<Lean | null> {
  const before = await Match.findOneAndUpdate(
    { _id: matchId, active: true, ...(opts.filter ?? {}) },
    [
      ...(opts.stages ?? []),
      {
        $set: {
          status: opts.status,
          active: false,
          closedReason: opts.reason,
          closedBy: opts.by ? oid(opts.by) : null,
        },
      },
      historyStage(opts.status, opts.note, opts.by ?? null),
    ],
    { new: false },
  ).lean();
  if (!before) return null;

  const wasMutual = before.status === 'MUTUALLY_ACCEPTED';
  const requestIds: string[] = before.participants.map((p: Lean) => String(p.request));
  if (opts.status === 'COMPLETED') {
    await MatchRequest.updateMany(
      { _id: { $in: requestIds }, activeMatch: before._id },
      { $set: { status: 'COMPLETED', open: false, activeMatch: null } },
    );
  } else {
    await releaseRequests(before);
    if (wasMutual && before.sharedTrip) {
      await Trip.updateOne(
        { _id: before.sharedTrip, status: { $nin: ['COMPLETED', 'CANCELLED'] } },
        { $set: { status: 'CANCELLED' } },
      );
    }
  }
  if (wasMutual) closeMatchRoom(matchId, opts.reason);

  const copy: Record<
    string,
    { type: 'MATCH_REJECTED' | 'MATCH_EXPIRED' | 'MATCH_ENDED'; title: string; body: string } | null
  > = {
    REJECTED: {
      type: 'MATCH_REJECTED',
      title: 'A proposal was declined',
      body: 'This one was not the right fit. Your request is back in the pool and we are still looking.',
    },
    EXPIRED: {
      type: 'MATCH_EXPIRED',
      title: 'A proposal expired',
      body: 'Nobody completed this proposal in time. Your request is back in the pool.',
    },
    CANCELLED: {
      type: 'MATCH_ENDED',
      title: wasMutual ? 'Your match has ended' : 'A proposal was withdrawn',
      body: wasMutual
        ? 'This match is no longer active and its chat is closed.'
        : 'This proposal is no longer available.',
    },
    COMPLETED: null,
  };
  const message = copy[opts.status];
  for (const p of before.participants) {
    const userId = String(p.user);
    emitToUser(userId, 'match:updated', { matchId, status: opts.status });
    // The person who acted does not need telling; nobody is told *why* (e.g. a block stays private).
    if (message && userId !== opts.by) {
      await notify({
        recipient: userId,
        ...message,
        link: `/matches/${matchId}`,
        dedupeKey: `match:${matchId}:${opts.status}`,
      });
    }
  }
  if (opts.status !== 'COMPLETED') {
    await rematch(requestIds.filter((id) => !opts.skipRematchFor?.includes(id)));
  }
  return before;
}

async function participantMatch(matchId: string, userId: string): Promise<Lean> {
  const match = await Match.findOne({ _id: matchId, 'participants.user': userId }).lean();
  if (!match) throw notFound('Match');
  return match;
}

/** Explains why a decision could not be applied, expiring the proposal on the spot if it is overdue. */
async function explainDecisionFailure(matchId: string, userId: string): Promise<AppError> {
  const match = await participantMatch(matchId, userId);
  const mine = match.participants.find((p: Lean) => String(p.user) === userId);
  if (match.status === 'EXPIRED')
    return conflict('This proposal has expired and can no longer be answered.', 'MATCH_EXPIRED');
  if (MATCH_OPEN_STATUSES.includes(match.status) && new Date(match.expiresAt) <= new Date()) {
    await closeActiveMatch(matchId, {
      status: 'EXPIRED',
      reason: 'EXPIRED',
      note: 'Proposal expired',
      filter: { status: { $in: MATCH_OPEN_STATUSES } },
    });
    return conflict('This proposal has expired and can no longer be answered.', 'MATCH_EXPIRED');
  }
  if (!MATCH_OPEN_STATUSES.includes(match.status)) return conflict('This proposal is already closed.', 'MATCH_CLOSED');
  if (mine.decision !== 'PENDING') return conflict('You have already responded to this proposal.', 'ALREADY_DECIDED');
  return conflict('This proposal could not be updated. Please refresh and try again.', 'MATCH_STATE_CHANGED');
}

/**
 * Records one participant's decision.
 *
 * ACCEPT is a single atomic pipeline update that (1) only matches while the
 * proposal is open, unexpired and this participant is still PENDING, (2) flips
 * just their decision and (3) derives the new status from BOTH decisions inside
 * the database. Two simultaneous accepts therefore always end MUTUALLY_ACCEPTED,
 * and an accept racing a reject/expiry can never resurrect a closed proposal.
 */
export async function decide(matchId: string, userId: string, decision: 'ACCEPT' | 'REJECT'): Promise<MatchDTO> {
  const me = oid(userId);
  const openFilter = {
    status: { $in: MATCH_OPEN_STATUSES },
    expiresAt: { $gt: new Date() },
    participants: { $elemMatch: { user: me, decision: 'PENDING' } },
  };
  const setMyDecision = (value: Decision) => ({
    $set: {
      participants: {
        $map: {
          input: '$participants',
          as: 'p',
          in: {
            $cond: [
              { $eq: ['$$p.user', me] },
              { $mergeObjects: ['$$p', { decision: value, decidedAt: '$$NOW' }] },
              '$$p',
            ],
          },
        },
      },
    },
  });

  if (decision === 'REJECT') {
    const closed = await closeActiveMatch(matchId, {
      status: 'REJECTED',
      reason: 'REJECTED',
      note: 'A traveller declined',
      by: userId,
      filter: openFilter,
      stages: [setMyDecision('REJECTED')],
    });
    if (!closed) throw await explainDecisionFailure(matchId, userId);
    return getMatch(matchId, userId);
  }

  const allAccepted = {
    $allElementsTrue: [{ $map: { input: '$participants', as: 'p', in: { $eq: ['$$p.decision', 'ACCEPTED'] } } }],
  };
  const updated = await Match.findOneAndUpdate(
    { _id: matchId, active: true, ...openFilter },
    [
      setMyDecision('ACCEPTED'),
      { $set: { status: { $cond: [allAccepted, 'MUTUALLY_ACCEPTED', 'PARTIALLY_ACCEPTED'] } } },
      historyStage('$status', 'A traveller accepted', userId),
    ],
    { new: true },
  ).lean();
  if (!updated) throw await explainDecisionFailure(matchId, userId);

  const partnerId = String(updated.participants.find((p: Lean) => String(p.user) !== userId)!.user);
  if (updated.status === 'MUTUALLY_ACCEPTED') {
    await onMutualAcceptance(updated);
  } else {
    emitToUser(partnerId, 'match:updated', { matchId, status: updated.status });
    await notify({
      recipient: partnerId,
      type: 'MATCH_ACCEPTED',
      title: 'Your match said yes',
      body: 'The other traveller accepted. Accept too to unlock chat and start planning together.',
      link: `/matches/${matchId}`,
      dedupeKey: `match:${matchId}:accepted:${userId}`,
    });
  }
  return getMatch(matchId, userId);
}

/** Runs exactly once per match — only the update that produced MUTUALLY_ACCEPTED reaches it. */
async function onMutualAcceptance(match: Lean) {
  const matchId = String(match._id);
  const requestIds = match.participants.map((p: Lean) => p.request);
  await MatchRequest.updateMany({ _id: { $in: requestIds }, activeMatch: match._id }, { $set: { status: 'MATCHED' } });

  try {
    const requests = await MatchRequest.find({ _id: { $in: requestIds } }).lean();
    const [a, b] = match.participants.map((p: Lean) => requests.find((r) => String(r._id) === String(p.request)));
    const start = new Date(Math.max(new Date(a.startDate).getTime(), new Date(b.startDate).getTime()));
    const end = new Date(Math.min(new Date(a.endDate).getTime(), new Date(b.endDate).getTime()));
    const place = await resolveDestination(
      a.destination,
      a.country,
      a.destinationRef ? String(a.destinationRef) : null,
    );
    const trip = await withTransaction(async (session) => {
      const created = await createTripRecord(
        String(a.user),
        {
          title: `${a.destination} duo trip`,
          description: 'Your shared Unknown Duo trip. Plan the itinerary and split costs together.',
          destination: place.destination,
          country: place.country,
          destinationKey: place.destinationKey,
          destinationRef: place.destinationRef,
          imageUrl: place.imageUrl,
          startDate: start,
          endDate: end < start ? start : end,
          budgetMinor: null,
          currency: a.currency,
          maxTravelers: 2,
          type: 'UNKNOWN_DUO',
          status: 'FULL',
          visibility: 'PRIVATE',
          travelStyle: a.travelStyle === b.travelStyle ? a.travelStyle : null,
          interests: match.sharedInterests ?? [],
          accommodation: null,
          match: match._id,
        },
        session,
      );
      await TripMembership.create(
        [{ trip: created._id, user: b.user, role: 'MEMBER', status: 'ACTIVE', joinedAt: new Date() }],
        { session },
      );
      await Trip.updateOne({ _id: created._id }, { $set: { memberCount: 2 } }, { session });
      return created;
    });
    await Match.updateOne({ _id: match._id, sharedTrip: null }, { $set: { sharedTrip: trip._id } });
    await logActivity(String(trip._id), String(a.user), 'TRIP', 'created', 'Shared trip created from a mutual match');
  } catch (err) {
    // The match itself is valid; the shared planning space can be recreated later.
    logger.error({ err, matchId }, 'Failed to create the shared trip for a mutual match');
  }

  for (const p of match.participants) {
    const userId = String(p.user);
    emitToUser(userId, 'match:updated', { matchId, status: 'MUTUALLY_ACCEPTED' });
    await notify({
      recipient: userId,
      type: 'MATCH_MUTUAL',
      title: "It's a mutual match!",
      body: 'You both accepted. Chat is now unlocked — say hello and start planning.',
      link: `/chat/${matchId}`,
      dedupeKey: `match:${matchId}:mutual`,
    });
  }
}

/** Either traveller can end a mutual match at any time; chat closes immediately. */
export async function unmatch(matchId: string, userId: string): Promise<MatchDTO> {
  const match = await participantMatch(matchId, userId);
  if (match.status !== 'MUTUALLY_ACCEPTED')
    throw conflict('Only an active mutual match can be ended. Decline a pending proposal instead.', 'MATCH_NOT_MUTUAL');
  const closed = await closeActiveMatch(matchId, {
    status: 'CANCELLED',
    reason: 'UNMATCHED',
    note: 'A traveller ended the match',
    by: userId,
    filter: { status: 'MUTUALLY_ACCEPTED', 'participants.user': oid(userId) },
  });
  if (!closed) throw conflict('This match is no longer active.', 'MATCH_CLOSED');
  return getMatch(matchId, userId);
}

export async function completeMatch(matchId: string, userId: string): Promise<MatchDTO> {
  const match = await participantMatch(matchId, userId);
  if (match.status !== 'MUTUALLY_ACCEPTED')
    throw conflict('Only an active mutual match can be marked as completed.', 'MATCH_NOT_MUTUAL');
  await closeActiveMatch(matchId, {
    status: 'COMPLETED',
    reason: 'COMPLETED',
    note: 'Marked as completed',
    by: userId,
    filter: { status: 'MUTUALLY_ACCEPTED', 'participants.user': oid(userId) },
  });
  if (match.sharedTrip)
    await Trip.updateOne({ _id: match.sharedTrip, status: { $ne: 'CANCELLED' } }, { $set: { status: 'COMPLETED' } });
  return getMatch(matchId, userId);
}

/** Ends every active match between two people (used when one blocks the other). */
export async function endMatchesBetween(userA: string, userB: string, by: string): Promise<number> {
  const active = await Match.find({ userPairKey: pairKey(userA, userB), active: true })
    .select('_id')
    .lean();
  let closed = 0;
  for (const m of active) {
    if (await closeActiveMatch(String(m._id), { status: 'CANCELLED', reason: 'BLOCKED', note: 'Match ended', by }))
      closed += 1;
  }
  return closed;
}

/** Removes a user from matching entirely (suspension, ban, account deletion). */
export async function withdrawUserFromMatching(userId: string, reason: string): Promise<void> {
  const active = await Match.find({ 'participants.user': userId, active: true }).select('_id participants').lean();
  const ownRequests = (await MatchRequest.find({ user: userId, open: true }).select('_id').lean()).map((r) =>
    String(r._id),
  );
  for (const m of active) {
    await closeActiveMatch(String(m._id), {
      status: 'CANCELLED',
      reason,
      note: 'Match ended',
      by: userId,
      skipRematchFor: ownRequests,
    });
  }
  await MatchRequest.updateMany(
    { user: userId, open: true },
    { $set: { status: 'CANCELLED', open: false, activeMatch: null } },
  );
}

/* ------------------------------------------------------------------- queries */

export async function getMatch(matchId: string, userId: string): Promise<MatchDTO> {
  // Non-participants get the same 404 as a match that does not exist.
  const match = await participantMatch(matchId, userId);
  const [dto] = await hydrateMatches([match], userId);
  return dto!;
}

export async function listMatches(
  userId: string,
  q: { page: number; limit: number; scope: 'active' | 'history' | 'all' },
) {
  const blocked = await blockedUserIds(userId);
  // Matches with someone the user has blocked (or been blocked by) are hidden from their lists.
  const and: Record<string, unknown>[] = [{ 'participants.user': oid(userId) }];
  if (blocked.length) and.push({ 'participants.user': { $nin: blocked.map(oid) } });
  const query = {
    $and: and,
    ...(q.scope === 'active' ? { active: true } : q.scope === 'history' ? { active: false } : {}),
  };
  const [rows, total] = await Promise.all([
    Match.find(query)
      .sort({ active: -1, updatedAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Match.countDocuments(query),
  ]);
  return { items: await hydrateMatches(rows, userId), meta: pageMeta(q.page, q.limit, total) };
}

/** Authorisation gate shared by REST chat endpoints and Socket.IO. */
export async function assertChatAccess(matchId: string, userId: string, mode: 'read' | 'write'): Promise<Lean> {
  if (!mongoose.isValidObjectId(matchId)) throw notFound('Conversation');
  const match = await Match.findOne({ _id: matchId, 'participants.user': userId }).lean();
  if (!match) throw notFound('Conversation');
  const allowed = mode === 'write' ? ['MUTUALLY_ACCEPTED'] : ['MUTUALLY_ACCEPTED', 'COMPLETED'];
  if (!allowed.includes(match.status)) {
    throw forbidden(
      MATCH_OPEN_STATUSES.includes(match.status)
        ? 'Chat unlocks only after both travellers accept the match.'
        : mode === 'write'
          ? 'This conversation is closed.'
          : 'This conversation is no longer available.',
      'CHAT_LOCKED',
    );
  }
  return match;
}

/* ----------------------------------------------------------------- scheduler */

/**
 * Idempotent, database-driven maintenance. Correctness never depends on this
 * running on time: accept/reject independently refuse overdue proposals. It can
 * be triggered by the in-process interval, by `npm run job:expire`, or by any
 * external scheduler.
 */
export async function runExpirySweep(
  now: Date = new Date(),
): Promise<{ expiredMatches: number; expiredRequests: number; repaired: number; proposals: number }> {
  const overdue: Lean[] = await Match.find({
    active: true,
    status: { $in: MATCH_OPEN_STATUSES },
    expiresAt: { $lte: now },
  })
    .select('_id')
    .limit(500)
    .lean();
  let expiredMatches = 0;
  for (const m of overdue) {
    const closed = await closeActiveMatch(String(m._id), {
      status: 'EXPIRED',
      reason: 'EXPIRED',
      note: 'Proposal expired',
      filter: { status: { $in: MATCH_OPEN_STATUSES }, expiresAt: { $lte: now } },
    });
    if (closed) expiredMatches += 1;
  }
  const expired = await MatchRequest.updateMany(
    { status: 'SEARCHING', expiresAt: { $lte: now } },
    { $set: { status: 'EXPIRED', open: false } },
  );
  // A crash between "reserve" and "create match" can strand a request as PROPOSED with no match.
  const repaired = await MatchRequest.updateMany(
    { status: 'PROPOSED', activeMatch: null, updatedAt: { $lt: new Date(now.getTime() - 120_000) } },
    { $set: { status: 'SEARCHING' } },
  );
  const searching = await MatchRequest.find({ status: 'SEARCHING', expiresAt: { $gt: now } })
    .sort({ updatedAt: 1 })
    .select('_id')
    .limit(200)
    .lean();
  let proposals = 0;
  for (const r of searching) {
    if (await runMatching(String(r._id)).catch(() => null)) proposals += 1;
  }
  return { expiredMatches, expiredRequests: expired.modifiedCount, repaired: repaired.modifiedCount, proposals };
}
