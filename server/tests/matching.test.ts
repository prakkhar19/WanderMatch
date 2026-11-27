import { describe, expect, it } from 'vitest';
import { Match, MatchRequest, Notification, Trip, TripMembership, User } from '../src/models';
import { runExpirySweep } from '../src/services/matching/engine';
import { pairKey } from '../src/services/user.service';
import { createUser, day, requestBody, uniquePlace, type Client } from './helpers/api';

/** Two verified travellers with compatible requests → one open proposal. */
async function proposal(overridesA: Record<string, unknown> = {}, overridesB: Record<string, unknown> = {}) {
  const place = uniquePlace();
  const a = await createUser({ name: 'Aarav Mehta' });
  const b = await createUser({ name: 'Meera Iyer' });
  const ra = await a.post('/api/matching/requests', requestBody({ ...place, ...overridesA }));
  const rb = await b.post(
    '/api/matching/requests',
    requestBody({
      ...place,
      startDate: day(62),
      endDate: day(68),
      interests: ['trekking', 'mountains', 'food', 'camping'],
      ...overridesB,
    }),
  );
  expect(ra.status).toBe(201);
  expect(rb.status).toBe(201);
  return {
    a,
    b,
    place,
    requestA: ra.body.data.request,
    requestB: rb.body.data.request,
    firstMatch: ra.body.data.match,
    match: rb.body.data.match,
  };
}
const status = async (c: Client, matchId: string) => (await c.get(`/api/matches/${matchId}`)).body.data.status;
const requestStatus = async (id: string) => (await MatchRequest.findById(id))!.status;

describe('matching requests', () => {
  it('creates a real request tied to a trip proposal', async () => {
    const u = await createUser();
    const res = await u.post('/api/matching/requests', requestBody(uniquePlace()));
    expect(res.status).toBe(201);
    const { request, match } = res.body.data;
    expect(match).toBeNull();
    expect(request).toMatchObject({ status: 'SEARCHING', days: 8, currency: 'INR', activeMatchId: null });
    const trip = await Trip.findById(request.tripId);
    expect(trip).toMatchObject({ type: 'UNKNOWN_DUO', visibility: 'PRIVATE', maxTravelers: 2 });
    expect(String(trip!.creator)).toBe(u.id);
    expect((await u.get('/api/matching/requests')).body.data).toHaveLength(1);
  });

  it('can offer one of the caller’s own trips, mirroring its destination and dates', async () => {
    const u = await createUser();
    const other = await createUser();
    const trip = (
      await u.post('/api/trips', {
        title: 'Solo in Hampi',
        destination: 'Hampi',
        country: 'India',
        startDate: day(30),
        endDate: day(34),
        type: 'SOLO',
        maxTravelers: 1,
      })
    ).body.data;
    const res = await u.post(
      '/api/matching/requests',
      requestBody({
        tripId: trip.id,
        destination: 'Ignored',
        country: 'Ignored',
        startDate: day(200),
        endDate: day(205),
      }),
    );
    expect(res.status).toBe(201);
    expect(res.body.data.request).toMatchObject({
      tripId: trip.id,
      destination: 'Hampi',
      startDate: day(30),
      endDate: day(34),
    });
    // The trip cannot be changed underneath an active request, nor reused for a second one.
    expect((await u.patch(`/api/trips/${trip.id}`, { startDate: day(31) })).body.code).toBe('TRIP_HAS_ACTIVE_REQUEST');
    expect((await u.delete(`/api/trips/${trip.id}`)).body.code).toBe('TRIP_HAS_ACTIVE_REQUEST');
    expect((await u.post('/api/matching/requests', requestBody({ tripId: trip.id }))).status).toBe(409);
    // Someone else's trip id behaves as if it did not exist.
    expect((await other.post('/api/matching/requests', requestBody({ tripId: trip.id }))).status).toBe(404);
  });

  it('validates input, rejects past dates and duplicate requests', async () => {
    const u = await createUser();
    const place = uniquePlace();
    expect((await u.post('/api/matching/requests', requestBody({ ...place, interests: [] }))).status).toBe(400);
    expect(
      (await u.post('/api/matching/requests', requestBody({ ...place, budgetMinMinor: 500, budgetMaxMinor: 100 })))
        .status,
    ).toBe(400);
    expect(
      (await u.post('/api/matching/requests', requestBody({ ...place, startDate: day(-20), endDate: day(-10) })))
        .status,
    ).toBe(400);
    expect(
      (await u.post('/api/matching/requests', requestBody({ ...place, travelStyle: 'time-traveller' }))).status,
    ).toBe(400);
    expect((await u.post('/api/matching/requests', requestBody(place))).status).toBe(201);
    const dupe = await u.post(
      '/api/matching/requests',
      requestBody({ ...place, startDate: day(64), endDate: day(70) }),
    );
    expect(dupe.status).toBe(409);
    expect(dupe.body.code).toBe('DUPLICATE_REQUEST');
  });

  it('requires a verified email', async () => {
    const u = await createUser({ verified: false });
    const res = await u.post('/api/matching/requests', requestBody(uniquePlace()));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('never lets one user read or cancel another user’s request', async () => {
    const a = await createUser();
    const b = await createUser();
    const id = (await a.post('/api/matching/requests', requestBody(uniquePlace()))).body.data.request.id;
    expect((await b.get(`/api/matching/requests/${id}`)).status).toBe(404);
    expect((await b.get(`/api/matching/requests/${id}/candidates`)).status).toBe(404);
    expect((await b.delete(`/api/matching/requests/${id}`)).status).toBe(404);
    expect(await requestStatus(id)).toBe('SEARCHING');
  });
});

describe('candidate filtering and ranking', () => {
  it('does not match different destinations or non-overlapping dates', async () => {
    const a = await createUser();
    const b = await createUser();
    const c = await createUser();
    const place = uniquePlace();
    await a.post('/api/matching/requests', requestBody(place));
    const elsewhere = await b.post('/api/matching/requests', requestBody(uniquePlace()));
    const later = await c.post(
      '/api/matching/requests',
      requestBody({ ...place, startDate: day(68), endDate: day(75) }),
    );
    expect(elsewhere.body.data.match).toBeNull();
    expect(later.body.data.match).toBeNull(); // adjacent dates, zero overlap
    expect(await Match.countDocuments({ 'participants.user': a.id })).toBe(0);
  });

  it('does not propose pairs below the minimum score', async () => {
    const place = uniquePlace();
    const a = await createUser();
    const b = await createUser();
    await a.post(
      '/api/matching/requests',
      requestBody({
        ...place,
        startDate: day(60),
        endDate: day(73),
        interests: ['nightlife'],
        travelStyle: 'luxury-traveler',
        budgetMinMinor: 50_000_000,
        budgetMaxMinor: 60_000_000,
      }),
    );
    // Same place, 2 shared days of 14, nothing else in common → 0.30 + 0.25·(4/16) ≈ 37 < 45
    const res = await b.post(
      '/api/matching/requests',
      requestBody({
        ...place,
        startDate: day(72),
        endDate: day(73),
        interests: ['camping'],
        travelStyle: 'budget-backpacker',
        budgetMinMinor: 500_000,
        budgetMaxMinor: 800_000,
      }),
    );
    expect(res.body.data.match).toBeNull();
  });

  it('proposes the highest-scoring candidate, not the one who has waited longest', async () => {
    const place = uniquePlace();
    const weak = await createUser({ name: 'Weak Fit' });
    const strong = await createUser({ name: 'Strong Fit' });
    const seeker = await createUser({ name: 'Seeker Person' });
    // The two waiting travellers have blocked each other, so both are still searching when the seeker arrives.
    await weak.post(`/api/users/${strong.id}/block`);
    // Created first: if ranking were by waiting time alone, the weak candidate would win.
    await weak.post(
      '/api/matching/requests',
      requestBody({
        ...place,
        startDate: day(64),
        endDate: day(75),
        interests: ['food', 'nightlife', 'shopping'],
        travelStyle: 'luxury-traveler',
        budgetMinMinor: 5_000_000,
        budgetMaxMinor: 9_000_000,
      }),
    );
    await strong.post('/api/matching/requests', requestBody(place));

    const res = await seeker.post('/api/matching/requests', requestBody(place));
    expect(res.body.data.match.partner.name).toBe('Strong');
    expect(res.body.data.match.compatibility.score).toBe(100);
    expect((await weak.get('/api/matches')).body.data).toEqual([]);
  });

  it('ranks candidate previews by score and honours discoverability settings', async () => {
    const place = uniquePlace();
    const window = { startDate: day(60), endDate: day(90) };
    const viewer = await createUser();
    const partner = await createUser({ name: 'Partner Person' });
    // The viewer and partner hold each other in a proposal, so later arrivals stay in the pool.
    const mine = (await viewer.post('/api/matching/requests', requestBody({ ...place, ...window }))).body.data.request;
    expect(
      (await partner.post('/api/matching/requests', requestBody({ ...place, ...window }))).body.data.match,
    ).not.toBeNull();

    // Four travellers whose dates overlap the viewer's long trip but not each other's.
    const arrivals = [
      {
        name: 'Okay Fit',
        body: {
          startDate: day(71),
          endDate: day(80),
          interests: ['trekking', 'beaches'],
          travelStyle: 'relaxed-explorer',
        },
      },
      { name: 'Great Fit', body: { startDate: day(60), endDate: day(69) } },
      { name: 'Hidden Person', body: { startDate: day(82), endDate: day(85) }, profileHidden: true },
      { name: 'Lowkey Person', body: { startDate: day(87), endDate: day(90), discoverable: false } },
    ];
    for (const arrival of arrivals) {
      const u = await createUser({ name: arrival.name });
      if (arrival.profileHidden) await u.patch('/api/profiles/me/settings', { privacy: { discoverable: false } });
      const res = await u.post('/api/matching/requests', requestBody({ ...place, ...arrival.body }));
      expect(res.body.data.match).toBeNull();
    }

    const list = (await viewer.get(`/api/matching/requests/${mine.id}/candidates`)).body.data;
    const names = list.map((c: { traveller: { name: string } }) => c.traveller.name);
    const scores = list.map((c: { compatibility: { score: number } }) => c.compatibility.score);
    // Best first; people who opted out of discovery and the viewer's current partner are absent.
    expect(names).toEqual(['Great', 'Okay']);
    expect(scores[0]).toBeGreaterThan(scores[1]);
    expect(list[0].compatibility.explanations).toContain('Dates overlap by 10 days');
    // Previews carry no contact details, surnames or internal identifiers.
    expect(JSON.stringify(list)).not.toMatch(/example\.com|dateOfBirth|passwordHash|tripId|Fit|Person/);
  });

  it('excludes suspended and unverified accounts from the pool', async () => {
    const place = uniquePlace();
    const suspended = await createUser();
    const unverifiedLater = await createUser();
    await suspended.post('/api/matching/requests', requestBody(place));
    await unverifiedLater.post('/api/matching/requests', requestBody(place));
    // Those two matched each other; reset so both are searching, then restrict them.
    await Match.deleteMany({ userPairKey: pairKey(suspended.id, unverifiedLater.id) });
    await MatchRequest.updateMany(
      { user: { $in: [suspended.id, unverifiedLater.id] } },
      { $set: { status: 'SEARCHING', activeMatch: null } },
    );
    await User.updateOne({ _id: suspended.id }, { $set: { status: 'SUSPENDED' } });
    await User.updateOne({ _id: unverifiedLater.id }, { $set: { emailVerified: false } });
    const seeker = await createUser();
    const res = await seeker.post('/api/matching/requests', requestBody(place));
    expect(res.body.data.match).toBeNull();
  });

  it('never matches blocked pairs, in either direction', async () => {
    const place = uniquePlace();
    const a = await createUser();
    const b = await createUser();
    expect((await a.post(`/api/users/${b.id}/block`)).status).toBe(200);
    await a.post('/api/matching/requests', requestBody(place));
    const res = await b.post('/api/matching/requests', requestBody(place));
    expect(res.body.data.match).toBeNull();
    expect(await Match.countDocuments({ userPairKey: pairKey(a.id, b.id) })).toBe(0);
  });
});

describe('proposal and mutual consent', () => {
  it('creates one proposal, notifies both travellers and explains the match', async () => {
    const { a, b, match, firstMatch, requestA, requestB } = await proposal();
    expect(firstMatch).toBeNull();
    expect(match).toMatchObject({
      status: 'PENDING_ACCEPTANCE',
      myDecision: 'PENDING',
      partnerDecision: 'PENDING',
      chatUnlocked: false,
      sharedTripId: null,
    });
    expect(match.compatibility.score).toBeGreaterThanOrEqual(45);
    expect(match.compatibility.explanations).toEqual(
      expect.arrayContaining([
        'Same destination',
        'Dates overlap by 6 days',
        '3 shared interests: Food, Mountains, Trekking',
        'Similar budget',
        'Same travel style',
      ]),
    );
    expect(match.compatibility.breakdown.destination).toEqual({ score: 1, weight: 0.3, available: true });
    expect(await requestStatus(requestA.id)).toBe('PROPOSED');
    expect(await requestStatus(requestB.id)).toBe('PROPOSED');
    for (const u of [a, b]) {
      const notes = (await u.get('/api/notifications')).body.data;
      expect(notes.filter((n: { type: string }) => n.type === 'MATCH_PROPOSAL')).toHaveLength(1);
      expect(notes[0].link).toBe(`/matches/${match.id}`);
    }
    const stored = await Match.findById(match.id);
    expect(stored!.pairKey).toBe(pairKey(requestA.id, requestB.id));
    expect(stored!.userPairKey).toBe(pairKey(a.id, b.id));
    expect(stored!.active).toBe(true);
  });

  it('shows only approved information about the other traveller before mutual acceptance', async () => {
    const { a, b, match } = await proposal();
    const view = (await a.get(`/api/matches/${match.id}`)).body.data;
    expect(view.partner.name).toBe('Meera'); // first name only
    const text = JSON.stringify(view);
    expect(text).not.toContain(b.email);
    expect(text).not.toMatch(/dateOfBirth|passwordHash|1996-04-12/);
    expect(view.partnerRequest.tripId).toBeUndefined();
    expect(view.partnerRequest).toMatchObject({
      destination: view.myRequest.destination,
      travelStyle: 'adventure-seeker',
    });
  });

  it('keeps chat locked after one acceptance and unlocks it only when both accept', async () => {
    const { a, b, match, requestA, requestB } = await proposal();
    const locked = await a.get(`/api/chat/${match.id}/messages`);
    expect(locked.status).toBe(403);
    expect(locked.body.code).toBe('CHAT_LOCKED');

    const first = await a.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' });
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({
      status: 'PARTIALLY_ACCEPTED',
      myDecision: 'ACCEPTED',
      partnerDecision: 'PENDING',
      chatUnlocked: false,
    });
    // One acceptance must never open the conversation — for either person.
    for (const u of [a, b]) {
      expect((await u.get(`/api/chat/${match.id}/messages`)).status).toBe(403);
      const send = await u.post(`/api/chat/${match.id}/messages`, { content: 'hello?' });
      expect(send.status).toBe(403);
      expect(send.body.code).toBe('CHAT_LOCKED');
    }
    expect((await a.get('/api/chat/conversations')).body.data).toEqual([]);
    expect((await b.get('/api/notifications')).body.data[0]).toMatchObject({ type: 'MATCH_ACCEPTED' });

    const again = await a.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ALREADY_DECIDED');
    const flip = await a.post(`/api/matches/${match.id}/decision`, { decision: 'REJECT' });
    expect(flip.status).toBe(409);

    const second = await b.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' });
    expect(second.body.data).toMatchObject({
      status: 'MUTUALLY_ACCEPTED',
      myDecision: 'ACCEPTED',
      partnerDecision: 'ACCEPTED',
      chatUnlocked: true,
    });
    expect(second.body.data.partner.name).toBe('Aarav Mehta'); // full name after mutual consent
    expect(await requestStatus(requestA.id)).toBe('MATCHED');
    expect(await requestStatus(requestB.id)).toBe('MATCHED');
    expect((await a.get(`/api/chat/${match.id}/messages`)).status).toBe(200);
    expect((await a.post(`/api/chat/${match.id}/messages`, { content: 'Hi Meera!' })).status).toBe(201);
    expect((await a.get('/api/notifications')).body.data.some((n: { type: string }) => n.type === 'MATCH_MUTUAL')).toBe(
      true,
    );

    // Both can now plan together in a shared private trip covering the overlapping dates.
    const tripId = second.body.data.sharedTripId;
    const trip = (await a.get(`/api/trips/${tripId}`)).body.data;
    expect(trip).toMatchObject({
      type: 'UNKNOWN_DUO',
      visibility: 'PRIVATE',
      memberCount: 2,
      startDate: day(62),
      endDate: day(67),
      matchId: match.id,
    });
    expect((await b.get(`/api/itinerary/${tripId}`)).status).toBe(200);
    expect(second.body.data.history.map((h: { status: string }) => h.status)).toEqual([
      'PENDING_ACCEPTANCE',
      'PARTIALLY_ACCEPTED',
      'MUTUALLY_ACCEPTED',
    ]);
  });

  it('hides matches from non-participants and refuses their decisions', async () => {
    const { match } = await proposal();
    const outsider = await createUser();
    expect((await outsider.get(`/api/matches/${match.id}`)).status).toBe(404);
    expect((await outsider.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' })).status).toBe(404);
    expect((await outsider.post(`/api/matches/${match.id}/unmatch`)).status).toBe(404);
    expect((await outsider.get(`/api/chat/${match.id}/messages`)).status).toBe(404);
    expect((await outsider.get('/api/matches')).body.data).toEqual([]);
    expect((await Match.findById(match.id))!.status).toBe('PENDING_ACCEPTANCE');
  });

  it('cannot be forced into a state by client-supplied fields', async () => {
    const { a, match } = await proposal();
    const res = await a.post(`/api/matches/${match.id}/decision`, {
      decision: 'ACCEPT',
      status: 'MUTUALLY_ACCEPTED',
      partnerDecision: 'ACCEPTED',
      userId: 'someone-else',
    });
    expect(res.body.data.status).toBe('PARTIALLY_ACCEPTED');
    expect((await a.post(`/api/matches/${match.id}/decision`, { decision: 'MAYBE' })).status).toBe(400);
  });
});

describe('rejection, cancellation and cooldown', () => {
  it('closes the proposal on rejection, returns both requests to the pool and never reactivates it', async () => {
    const { a, b, match, requestA, requestB } = await proposal();
    const rejected = await a.post(`/api/matches/${match.id}/decision`, { decision: 'REJECT' });
    expect(rejected.body.data).toMatchObject({
      status: 'REJECTED',
      myDecision: 'REJECTED',
      chatUnlocked: false,
      closedReason: 'REJECTED',
    });
    const late = await b.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('MATCH_CLOSED');
    expect(await status(b, match.id)).toBe('REJECTED');
    expect((await b.get(`/api/chat/${match.id}/messages`)).status).toBe(403);
    expect((await b.get('/api/notifications')).body.data[0]).toMatchObject({ type: 'MATCH_REJECTED' });
    // Both keep searching, but the same pair is not re-proposed during the cooldown…
    expect(await requestStatus(requestA.id)).toBe('SEARCHING');
    expect(await requestStatus(requestB.id)).toBe('SEARCHING');
    await runExpirySweep();
    expect(await Match.countDocuments({ userPairKey: pairKey(a.id, b.id) })).toBe(1);
    expect((await a.get('/api/matches?scope=active')).body.data).toEqual([]);
    expect((await a.get('/api/matches?scope=history')).body.data).toHaveLength(1);
  });

  it('re-matches a released request with a different compatible traveller', async () => {
    const { a, b, place, match } = await proposal();
    const c = await createUser({ name: 'Charu Nair' });
    const waiting = (await c.post('/api/matching/requests', requestBody(place))).body.data;
    expect(waiting.match).toBeNull(); // a and b are both tied up in their proposal
    await b.post(`/api/matches/${match.id}/decision`, { decision: 'REJECT' });
    // a is released first and immediately paired with the waiting traveller.
    const active = (await a.get('/api/matches?scope=active')).body.data;
    expect(active).toHaveLength(1);
    expect(active[0].partner.name).toBe('Charu');
    expect(active[0].id).not.toBe(match.id);
  });

  it('pairs the same two people again once the cooldown has passed', async () => {
    const { a, b, match } = await proposal();
    await a.post(`/api/matches/${match.id}/decision`, { decision: 'REJECT' });
    await Match.updateOne(
      { _id: match.id },
      { $set: { updatedAt: new Date(Date.now() - 31 * 86_400_000) } },
      { timestamps: false },
    );
    const sweep = await runExpirySweep();
    expect(sweep.proposals).toBe(1);
    expect(await Match.countDocuments({ userPairKey: pairKey(a.id, b.id) })).toBe(2);
    expect(await Match.countDocuments({ userPairKey: pairKey(a.id, b.id), active: true })).toBe(1);
  });

  it('withdraws the open proposal when a request is cancelled', async () => {
    const { a, b, match, requestA, requestB } = await proposal();
    const cancelled = await a.delete(`/api/matching/requests/${requestA.id}`);
    expect(cancelled.body.data.status).toBe('CANCELLED');
    expect(await status(b, match.id)).toBe('CANCELLED');
    expect(await requestStatus(requestB.id)).toBe('SEARCHING');
    expect((await b.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' })).status).toBe(409);
    expect((await a.delete(`/api/matching/requests/${requestA.id}`)).status).toBe(409);
  });

  it('unmatching ends a mutual match, closes chat for both and cancels the shared trip', async () => {
    const { a, b, match } = await proposal();
    await a.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' });
    const mutual = (await b.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' })).body.data;
    await a.post(`/api/chat/${match.id}/messages`, { content: 'See you there' });
    expect((await a.post(`/api/matches/${match.id}/decision`, { decision: 'REJECT' })).status).toBe(409);

    const ended = await b.post(`/api/matches/${match.id}/unmatch`);
    expect(ended.body.data).toMatchObject({ status: 'CANCELLED', chatUnlocked: false, closedReason: 'UNMATCHED' });
    for (const u of [a, b]) {
      expect((await u.get(`/api/chat/${match.id}/messages`)).status).toBe(403);
      expect((await u.post(`/api/chat/${match.id}/messages`, { content: 'still there?' })).status).toBe(403);
    }
    expect((await Trip.findById(mutual.sharedTripId))!.status).toBe('CANCELLED');
    expect((await b.post(`/api/matches/${match.id}/unmatch`)).status).toBe(409);
    expect((await a.get('/api/notifications')).body.data[0]).toMatchObject({ type: 'MATCH_ENDED' });
  });
});

describe('expiry', () => {
  it('refuses to accept an expired proposal even before the scheduler has run', async () => {
    const { a, b, match, requestA } = await proposal();
    await Match.updateOne({ _id: match.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await a.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('MATCH_EXPIRED');
    expect(await status(a, match.id)).toBe('EXPIRED');
    expect((await b.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' })).body.code).toBe('MATCH_EXPIRED');
    expect(await requestStatus(requestA.id)).toBe('SEARCHING');
    expect((await a.get(`/api/chat/${match.id}/messages`)).status).toBe(403);
  });

  it('expires overdue proposals and requests in the scheduled sweep, exactly once', async () => {
    const { a, b, match, requestA, requestB } = await proposal();
    await a.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' }); // partially accepted proposals expire too
    await Match.updateOne({ _id: match.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await MatchRequest.updateOne({ _id: requestB.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    const first = await runExpirySweep();
    expect(first.expiredMatches).toBe(1);
    const stored = await Match.findById(match.id);
    expect(stored).toMatchObject({ status: 'EXPIRED', active: false, closedReason: 'EXPIRED' });
    expect(await requestStatus(requestA.id)).toBe('SEARCHING');
    expect(await requestStatus(requestB.id)).toBe('EXPIRED'); // its own deadline had passed as well
    expect((await runExpirySweep()).expiredMatches).toBe(0);
    for (const u of [a, b]) {
      expect(await Notification.countDocuments({ recipient: u.id, type: 'MATCH_EXPIRED' })).toBe(1);
    }
    expect((await a.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' })).status).toBe(409);
  });

  it('expires lone requests whose deadline has passed', async () => {
    const u = await createUser();
    const id = (await u.post('/api/matching/requests', requestBody(uniquePlace()))).body.data.request.id;
    await MatchRequest.updateOne({ _id: id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const sweep = await runExpirySweep();
    expect(sweep.expiredRequests).toBeGreaterThanOrEqual(1);
    expect(await requestStatus(id)).toBe('EXPIRED');
  });
});

describe('duplicate prevention and concurrency', () => {
  it('enforces one active match per pair at the database level', async () => {
    const { match } = await proposal();
    const existing = (await Match.findById(match.id))!.toObject();
    const { _id, ...copy } = existing;
    void _id;
    await expect(Match.create(copy)).rejects.toMatchObject({ code: 11000 });
    // …while closed history rows for the same pair are allowed.
    await expect(Match.create({ ...copy, active: false, status: 'REJECTED' })).resolves.toBeTruthy();
  });

  it('creates exactly one proposal when compatible requests arrive simultaneously', async () => {
    const place = uniquePlace();
    const users = await Promise.all([createUser(), createUser()]);
    const results = await Promise.all(users.map((u) => u.post('/api/matching/requests', requestBody(place))));
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    await runExpirySweep(); // picks up the pair if both engines backed off
    const matches = await Match.find({ userPairKey: pairKey(users[0]!.id, users[1]!.id) });
    expect(matches).toHaveLength(1);
    expect(matches[0]!.status).toBe('PENDING_ACCEPTANCE');
    expect(
      await MatchRequest.countDocuments({
        user: { $in: users.map((u) => u.id) },
        status: 'PROPOSED',
        activeMatch: matches[0]!._id,
      }),
    ).toBe(2);
  });

  it('never double-books a request when several travellers want the same partner at once', async () => {
    const place = uniquePlace();
    const target = await createUser();
    await target.post('/api/matching/requests', requestBody(place));
    const suitors = await Promise.all(Array.from({ length: 4 }, () => createUser()));
    await Promise.all(suitors.map((u) => u.post('/api/matching/requests', requestBody(place))));
    await runExpirySweep();
    const everyone = [target, ...suitors].map((u) => u.id);
    const active = await Match.find({ 'participants.user': { $in: everyone }, active: true });
    const seen = active.flatMap((m) => m.participants.map((p) => String(p.user)));
    expect(new Set(seen).size).toBe(seen.length); // nobody appears in two active proposals
    expect(active).toHaveLength(2); // five travellers → two pairs, one left searching
    expect(await MatchRequest.countDocuments({ user: { $in: everyone }, status: 'SEARCHING' })).toBe(1);
  });

  it('resolves simultaneous acceptances to a single mutual match with one shared trip', async () => {
    const { a, b, match } = await proposal();
    const [ra, rb] = await Promise.all([
      a.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' }),
      b.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' }),
    ]);
    expect([ra.status, rb.status]).toEqual([200, 200]);
    const stored = (await Match.findById(match.id))!;
    expect(stored.status).toBe('MUTUALLY_ACCEPTED');
    expect(stored.participants.map((p) => p.decision)).toEqual(['ACCEPTED', 'ACCEPTED']);
    expect(await Trip.countDocuments({ match: match.id })).toBe(1);
    expect(await TripMembership.countDocuments({ trip: stored.sharedTrip, status: 'ACTIVE' })).toBe(2);
    for (const u of [a, b])
      expect(await Notification.countDocuments({ recipient: u.id, type: 'MATCH_MUTUAL' })).toBe(1);
  });

  it('never ends up mutual when an accept races a reject', async () => {
    for (let i = 0; i < 3; i += 1) {
      const { a, b, match } = await proposal();
      const [accept, reject] = await Promise.all([
        a.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' }),
        b.post(`/api/matches/${match.id}/decision`, { decision: 'REJECT' }),
      ]);
      expect(reject.status).toBe(200);
      expect([200, 409]).toContain(accept.status);
      const stored = (await Match.findById(match.id))!;
      expect(stored.status).toBe('REJECTED');
      expect(stored.active).toBe(false);
      expect((await a.get(`/api/chat/${match.id}/messages`)).status).toBe(403);
      expect(await Trip.countDocuments({ match: match.id })).toBe(0);
    }
  });

  it('applies only one of several simultaneous decisions from the same person', async () => {
    const { a, match } = await proposal();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => a.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' })),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
    const stored = (await Match.findById(match.id))!;
    expect(stored.status).toBe('PARTIALLY_ACCEPTED');
    expect(stored.history).toHaveLength(2);
  });

  it('will not confirm someone for overlapping dates twice', async () => {
    const { a, b, match, place } = await proposal();
    await a.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' });
    await b.post(`/api/matches/${match.id}/decision`, { decision: 'ACCEPT' });
    const again = await a.post(
      '/api/matching/requests',
      requestBody({ ...uniquePlace(), startDate: day(65), endDate: day(72) }),
    );
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ALREADY_MATCHED_FOR_DATES');
    // …and an already-confirmed traveller is never offered to a newcomer.
    const newcomer = await createUser();
    expect((await newcomer.post('/api/matching/requests', requestBody(place))).body.data.match).toBeNull();
  });
});
