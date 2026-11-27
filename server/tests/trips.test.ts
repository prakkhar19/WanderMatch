import { describe, expect, it } from 'vitest';
import { Trip, TripMembership } from '../src/models';
import { anonymous, createUser, day, tripBody } from './helpers/api';

describe('trip CRUD', () => {
  it('creates, reads, updates, duplicates, cancels and deletes a trip', async () => {
    const owner = await createUser();
    const created = await owner.post('/api/trips', tripBody({ type: 'SOLO', maxTravelers: 1 }));
    expect(created.status).toBe(201);
    const trip = created.body.data;
    expect(trip).toMatchObject({
      title: 'Monsoon in Meghalaya',
      destination: 'Shillong',
      country: 'India',
      days: 7,
      type: 'SOLO',
      status: 'OPEN',
      memberCount: 1,
      myRole: 'OWNER',
      currency: 'INR',
      budgetMinor: 3_000_000,
    });
    // Free text was matched onto the curated destination, so it gets an id and an image.
    expect(trip.destinationId).toMatch(/^[a-f0-9]{24}$/);
    expect(trip.imageUrl).toMatch(/^https:\/\/images\.unsplash\.com/);
    expect(trip.members).toHaveLength(1);

    const mine = await owner.get('/api/trips');
    expect(mine.body.meta.total).toBe(1);
    expect(mine.body.data[0].id).toBe(trip.id);

    const updated = await owner.patch(`/api/trips/${trip.id}`, {
      title: 'Meghalaya in the rain',
      budgetMinor: 3_500_000,
      endDate: day(48),
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ title: 'Meghalaya in the rain', budgetMinor: 3_500_000, days: 9 });

    const copy = await owner.post(`/api/trips/${trip.id}/duplicate`);
    expect(copy.status).toBe(201);
    expect(copy.body.data).toMatchObject({
      title: 'Meghalaya in the rain (copy)',
      status: 'DRAFT',
      visibility: 'PRIVATE',
    });
    expect(copy.body.data.id).not.toBe(trip.id);

    const cancelled = await owner.patch(`/api/trips/${trip.id}`, { status: 'CANCELLED' });
    expect(cancelled.body.data.status).toBe('CANCELLED');
    const reopen = await owner.patch(`/api/trips/${trip.id}`, { status: 'OPEN' });
    expect(reopen.status).toBe(409);
    expect(reopen.body.code).toBe('INVALID_STATUS_TRANSITION');

    expect((await owner.delete(`/api/trips/${trip.id}`)).status).toBe(200);
    expect((await owner.get(`/api/trips/${trip.id}`)).status).toBe(404);
    expect(await TripMembership.countDocuments({ trip: trip.id })).toBe(0);
    const history = await owner.get(`/api/trips/${copy.body.data.id}/activity`);
    expect(history.body.data[0].summary).toMatch(/Duplicated/);
  });

  it('validates trip input', async () => {
    const u = await createUser();
    expect((await u.post('/api/trips', tripBody({ endDate: day(10), startDate: day(20) }))).status).toBe(400);
    expect((await u.post('/api/trips', tripBody({ type: 'SOLO', maxTravelers: 3 }))).status).toBe(400);
    expect((await u.post('/api/trips', tripBody({ type: 'GROUP', maxTravelers: 1 }))).status).toBe(400);
    expect((await u.post('/api/trips', tripBody({ currency: 'XXX' }))).status).toBe(400);
    expect((await u.post('/api/trips', tripBody({ budgetMinor: 10.5 }))).status).toBe(400);
    expect((await u.post('/api/trips', tripBody({ title: '' }))).status).toBe(400);
    expect((await u.get('/api/trips/not-an-id')).status).toBe(400);
  });
});

describe('visibility and ownership', () => {
  it('hides private trips from everyone but members, as "not found"', async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const guest = await anonymous();
    const trip = (await owner.post('/api/trips', tripBody())).body.data;
    for (const viewer of [stranger, guest]) {
      const res = await viewer.get(`/api/trips/${trip.id}`);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('RESOURCE_NOT_FOUND');
    }
    expect((await stranger.patch(`/api/trips/${trip.id}`, { title: 'Hijacked trip' })).status).toBe(404);
    expect((await stranger.delete(`/api/trips/${trip.id}`)).status).toBe(404);
    expect((await stranger.post(`/api/trips/${trip.id}/duplicate`)).status).toBe(404);
    expect((await stranger.get(`/api/trips/${trip.id}/activity`)).status).toBe(404);
    expect((await Trip.findById(trip.id))!.title).toBe('Monsoon in Meghalaya');
  });

  it('shows public trips with approved fields only and lets only the owner change them', async () => {
    const owner = await createUser({ name: 'Farah Khan' });
    const stranger = await createUser();
    const trip = (await owner.post('/api/trips', tripBody({ visibility: 'PUBLIC' }))).body.data;
    const view = await stranger.get(`/api/trips/${trip.id}`);
    expect(view.status).toBe(200);
    expect(view.body.data.members).toBeUndefined();
    expect(view.body.data.myRole).toBeNull();
    expect(view.body.data.creator.name).toBe('Farah'); // first name only for non-members
    expect(JSON.stringify(view.body.data)).not.toContain(owner.email);
    const edit = await stranger.patch(`/api/trips/${trip.id}`, { title: 'Hijacked trip' });
    expect(edit.status).toBe(403);
    expect(edit.body.code).toBe('NOT_A_MEMBER');
    expect((await stranger.delete(`/api/trips/${trip.id}`)).status).toBe(403);
    // Guests can browse public trips too.
    expect((await (await anonymous()).get(`/api/trips/${trip.id}`)).status).toBe(200);
  });

  it('keeps drafts out of public view even when marked public', async () => {
    const owner = await createUser();
    const trip = (await owner.post('/api/trips', tripBody({ visibility: 'PUBLIC', status: 'DRAFT' }))).body.data;
    expect((await (await createUser()).get(`/api/trips/${trip.id}`)).status).toBe(404);
  });
});

describe('group membership', () => {
  it('runs the full invite → accept → remove lifecycle with backend-enforced roles', async () => {
    const owner = await createUser({ name: 'Owner Person' });
    const friend = await createUser({ name: 'Friend Person' });
    const other = await createUser();
    const trip = (await owner.post('/api/trips', tripBody({ maxTravelers: 2 }))).body.data;

    // Only the owner may invite.
    expect((await friend.post(`/api/trip-members/${trip.id}/invite`, { email: other.email })).status).toBe(404);
    // Unknown emails get the same answer as real ones (no account enumeration) and create nothing.
    const ghost = await owner.post(`/api/trip-members/${trip.id}/invite`, { email: 'nobody-here@example.com' });
    const invite = await owner.post(`/api/trip-members/${trip.id}/invite`, { email: friend.email });
    expect(invite.status).toBe(200);
    expect(ghost.status).toBe(200);
    expect(ghost.body.message).toBe(invite.body.message);
    expect(await TripMembership.countDocuments({ trip: trip.id })).toBe(2);

    const pending = await friend.get('/api/trips/invitations');
    expect(pending.body.data).toHaveLength(1);
    expect(pending.body.data[0]).toMatchObject({ id: trip.id, myMembershipStatus: 'INVITED' });
    const note = await friend.get('/api/notifications');
    expect(note.body.data[0]).toMatchObject({ type: 'TRIP_INVITATION', read: false, link: `/trips/${trip.id}` });
    // Invitees can see the summary but not collaborate yet.
    expect((await friend.get(`/api/trips/${trip.id}`)).status).toBe(200);
    expect((await friend.get(`/api/itinerary/${trip.id}`)).status).toBe(403);

    // The trip only has two places: one is the owner, one is reserved by the invitation.
    const full = await owner.post(`/api/trip-members/${trip.id}/invite`, { email: other.email });
    expect(full.status).toBe(409);
    expect(full.body.code).toBe('TRIP_FULL');

    const joined = await friend.post(`/api/trip-members/${trip.id}/respond`, { accept: true });
    expect(joined.status).toBe(200);
    expect(joined.body.data).toMatchObject({ memberCount: 2, status: 'FULL', myRole: 'MEMBER' });
    expect(joined.body.data.members.map((m: { user: { name: string } }) => m.user.name).sort()).toEqual([
      'Friend Person',
      'Owner Person',
    ]);

    // Members collaborate but cannot use owner powers.
    expect((await friend.get(`/api/itinerary/${trip.id}`)).status).toBe(200);
    const edit = await friend.patch(`/api/trips/${trip.id}`, { title: 'Member rename' });
    expect(edit.status).toBe(403);
    expect(edit.body.code).toBe('OWNER_ONLY');
    expect((await friend.delete(`/api/trip-members/${trip.id}/members/${owner.id}`)).status).toBe(403);
    expect((await owner.delete(`/api/trip-members/${trip.id}/members/${owner.id}`)).status).toBe(400);

    expect((await owner.delete(`/api/trip-members/${trip.id}/members/${friend.id}`)).status).toBe(200);
    expect((await friend.get(`/api/trips/${trip.id}`)).status).toBe(404);
    expect((await friend.get(`/api/itinerary/${trip.id}`)).status).toBe(404);
    const after = (await owner.get(`/api/trips/${trip.id}`)).body.data;
    expect(after).toMatchObject({ memberCount: 1, status: 'OPEN' });
    const history = (await owner.get(`/api/trips/${trip.id}/activity?area=MEMBERS`)).body.data.map(
      (h: { summary: string }) => h.summary,
    );
    expect(history).toEqual(['Removed a member', 'Joined the trip', 'Sent an invitation']);
  });

  it('lets members decline or leave, and never over-fills a trip', async () => {
    const owner = await createUser();
    const a = await createUser();
    const b = await createUser();
    const trip = (await owner.post('/api/trips', tripBody({ maxTravelers: 3 }))).body.data;
    await owner.post(`/api/trip-members/${trip.id}/invite`, { email: a.email });
    await owner.post(`/api/trip-members/${trip.id}/invite`, { email: b.email });
    expect((await a.post(`/api/trip-members/${trip.id}/respond`, { accept: false })).status).toBe(200);
    expect((await a.post(`/api/trip-members/${trip.id}/respond`, { accept: true })).status).toBe(404);
    expect((await b.post(`/api/trip-members/${trip.id}/respond`, { accept: true })).body.data.memberCount).toBe(2);
    expect((await owner.post(`/api/trip-members/${trip.id}/leave`)).status).toBe(400);
    expect((await b.post(`/api/trip-members/${trip.id}/leave`)).status).toBe(200);
    expect((await Trip.findById(trip.id))!.memberCount).toBe(1);

    // Two invitees race for the single remaining seat: exactly one gets it.
    const tight = (await owner.post('/api/trips', tripBody({ maxTravelers: 3 }))).body.data;
    await owner.post(`/api/trip-members/${tight.id}/invite`, { email: a.email });
    await owner.post(`/api/trip-members/${tight.id}/invite`, { email: b.email });
    await owner.patch(`/api/trips/${tight.id}`, { maxTravelers: 2 });
    const results = await Promise.all([
      a.post(`/api/trip-members/${tight.id}/respond`, { accept: true }),
      b.post(`/api/trip-members/${tight.id}/respond`, { accept: true }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await Trip.findById(tight.id))!.memberCount).toBe(2);
    expect(await TripMembership.countDocuments({ trip: tight.id, status: 'ACTIVE' })).toBe(2);
  });

  it('does not allow invitations on solo trips', async () => {
    const owner = await createUser();
    const trip = (await owner.post('/api/trips', tripBody({ type: 'SOLO', maxTravelers: 1 }))).body.data;
    const res = await owner.post(`/api/trip-members/${trip.id}/invite`, { email: (await createUser()).email });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('NOT_A_GROUP_TRIP');
  });
});

describe('discovery, destinations and saved items', () => {
  it('searches and filters public trips on the server with pagination', async () => {
    const owner = await createUser();
    await owner.post(
      '/api/trips',
      tripBody({
        title: 'Zephyr Goa beach week',
        destination: 'Goa',
        visibility: 'PUBLIC',
        interests: ['beaches', 'food'],
        travelStyle: 'relaxed-explorer',
        budgetMinor: 2_000_000,
        maxTravelers: 6,
      }),
    );
    await owner.post(
      '/api/trips',
      tripBody({
        title: 'Zephyr Ladakh bike circuit',
        destination: 'Leh-Ladakh',
        visibility: 'PUBLIC',
        interests: ['road-trips'],
        travelStyle: 'adventure-seeker',
        budgetMinor: 6_000_000,
        startDate: day(90),
        endDate: day(100),
      }),
    );
    await owner.post(
      '/api/trips',
      tripBody({
        title: 'Zephyr Bali surf camp',
        destination: 'Bali',
        country: 'Indonesia',
        visibility: 'PUBLIC',
        currency: 'USD',
        budgetMinor: 90_000,
        interests: ['beaches', 'water-sports'],
      }),
    );
    await owner.post('/api/trips', tripBody({ title: 'Secret plan', destination: 'Goa', visibility: 'PRIVATE' }));
    const guest = await anonymous();
    const titles = async (qs: string) =>
      (await guest.get(`/api/trips/discover?limit=50&${qs}`)).body.data
        .map((t: { title: string }) => t.title)
        .filter((t: string) => t.startsWith('Zephyr'))
        .map((t: string) => t.replace('Zephyr ', ''))
        .sort();

    expect(await titles('')).toEqual(['Bali surf camp', 'Goa beach week', 'Ladakh bike circuit']);
    expect(await titles('q=goa')).toEqual(['Goa beach week']);
    expect(await titles('country=indonesia')).toEqual(['Bali surf camp']);
    expect(await titles('interests=beaches')).toEqual(['Bali surf camp', 'Goa beach week']);
    expect(await titles('style=adventure-seeker')).toEqual(['Ladakh bike circuit']);
    expect(await titles(`from=${day(85)}`)).toEqual(['Ladakh bike circuit']);
    expect(await titles(`to=${day(50)}`)).toEqual(['Bali surf camp', 'Goa beach week']);
    expect(await titles('groupSize=4')).toEqual(['Bali surf camp', 'Ladakh bike circuit']);
    // Budget filters never compare across currencies: an INR ceiling only returns INR trips.
    expect(await titles('budgetMaxMinor=3000000&currency=INR')).toEqual(['Goa beach week']);
    expect(await titles('budgetMaxMinor=100000&currency=USD')).toEqual(['Bali surf camp']);

    const paged = await guest.get('/api/trips/discover?q=zephyr&limit=2&page=2');
    expect(paged.body.meta).toEqual({ page: 2, limit: 2, total: 3, pages: 2 });
    expect(paged.body.data).toHaveLength(1);
    expect((await guest.get('/api/trips/discover?limit=500')).status).toBe(400);
    expect((await guest.get('/api/trips/discover?style=nonsense')).status).toBe(400);
  });

  it('serves curated destinations with search, details and related trips', async () => {
    const guest = await anonymous();
    const all = await guest.get('/api/destinations?limit=50');
    expect(all.body.meta.total).toBeGreaterThanOrEqual(30);
    const search = await guest.get('/api/destinations?q=mana');
    expect(search.body.data.map((d: { name: string }) => d.name)).toEqual(['Manali']);
    const beaches = await guest.get('/api/destinations?interests=beaches&country=India');
    expect(
      beaches.body.data.every(
        (d: { country: string; interests: string[] }) => d.country === 'India' && d.interests.includes('beaches'),
      ),
    ).toBe(true);
    const detail = await guest.get('/api/destinations/manali-india');
    expect(detail.body.data).toMatchObject({ name: 'Manali', budgetCurrency: 'INR' });
    expect(detail.body.data.estimatedDailyBudget.budget).toBeGreaterThan(0);
    expect((await guest.get('/api/destinations/atlantis')).status).toBe(404);
    expect((await guest.get('/api/destinations/countries')).body.data).toContain('Japan');
    expect((await guest.get(`/api/destinations/${detail.body.data.id}/trips`)).status).toBe(200);
  });

  it('saves and unsaves trips and destinations per user', async () => {
    const owner = await createUser();
    const u = await createUser();
    const trip = (await owner.post('/api/trips', tripBody({ visibility: 'PUBLIC' }))).body.data;
    const secret = (await owner.post('/api/trips', tripBody({ visibility: 'PRIVATE' }))).body.data;
    const dest = (await u.get('/api/destinations/goa-india')).body.data;
    expect((await u.post(`/api/trips/${trip.id}/save`)).status).toBe(200);
    expect((await u.post(`/api/trips/${trip.id}/save`)).status).toBe(200); // idempotent
    expect((await u.post(`/api/trips/${secret.id}/save`)).status).toBe(404); // cannot save what you cannot see
    expect((await u.post(`/api/destinations/${dest.id}/save`)).status).toBe(200);
    expect((await u.get('/api/trips/saved')).body.data.map((t: { id: string }) => t.id)).toEqual([trip.id]);
    expect((await u.get('/api/destinations/saved')).body.data.map((d: { name: string }) => d.name)).toEqual(['Goa']);
    expect((await u.get(`/api/trips/${trip.id}`)).body.data.saved).toBe(true);
    expect((await owner.get('/api/trips/saved')).body.data).toEqual([]);
    // A saved trip that goes private disappears from the saver's list.
    await owner.patch(`/api/trips/${trip.id}`, { visibility: 'PRIVATE' });
    expect((await u.get('/api/trips/saved')).body.data).toEqual([]);
    await u.delete(`/api/destinations/${dest.id}/save`);
    expect((await u.get('/api/destinations/saved')).body.data).toEqual([]);
    expect((await (await anonymous()).get('/api/trips/saved')).status).toBe(401);
  });

  it('builds the dashboard from real data', async () => {
    const u = await createUser();
    await u.patch('/api/profiles/me', { interests: ['beaches', 'food'] });
    await u.post('/api/trips', tripBody({ type: 'SOLO', maxTravelers: 1 }));
    const res = await u.get('/api/profiles/me/dashboard');
    expect(res.status).toBe(200);
    expect(res.body.data.counts).toMatchObject({ trips: 1, activeRequests: 0, pendingProposals: 0, mutualMatches: 0 });
    expect(res.body.data.upcomingTrips).toHaveLength(1);
    expect(res.body.data.recommendedDestinations.length).toBeGreaterThan(0);
    expect(
      res.body.data.recommendedDestinations[0].interests.some((i: string) => ['beaches', 'food'].includes(i)),
    ).toBe(true);
  });
});
