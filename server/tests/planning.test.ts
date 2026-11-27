import { describe, expect, it } from 'vitest';
import { Expense, ItineraryItem } from '../src/models';
import { createUser, day, tripBody, type Client } from './helpers/api';
import { mutualMatch } from './helpers/match';

async function groupTrip(extra = 2) {
  const owner = await createUser({ name: 'Owner One' });
  const trip = (await owner.post('/api/trips', tripBody({ maxTravelers: 5 }))).body.data;
  const members: Client[] = [];
  for (let i = 0; i < extra; i += 1) {
    const m = await createUser({ name: `Member ${i + 1}` });
    await owner.post(`/api/trip-members/${trip.id}/invite`, { email: m.email });
    await m.post(`/api/trip-members/${trip.id}/respond`, { accept: true });
    members.push(m);
  }
  return { owner, members, tripId: trip.id as string };
}
const activity = (overrides: Record<string, unknown> = {}) => ({
  day: 1,
  title: 'Nohkalikai Falls',
  category: 'SIGHTSEEING',
  startTime: '09:00',
  endTime: '11:30',
  location: 'Cherrapunji',
  notes: 'Carry rain jackets',
  estimatedCostMinor: 50_000,
  ...overrides,
});

describe('itinerary', () => {
  it('adds, edits, moves, reorders and deletes activities with authorship recorded', async () => {
    const { owner, members, tripId } = await groupTrip(1);
    const member = members[0]!;
    const first = await owner.post(`/api/itinerary/${tripId}`, activity());
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({
      day: 1,
      order: 0,
      title: 'Nohkalikai Falls',
      category: 'SIGHTSEEING',
      currency: 'INR',
      version: 0,
      estimatedCostMinor: 50_000,
    });
    expect(first.body.data.createdBy.name).toBe('Owner');
    const second = (
      await member.post(
        `/api/itinerary/${tripId}`,
        activity({ title: 'Lunch at Orange Roots', category: 'FOOD', startTime: '13:00', endTime: null }),
      )
    ).body.data;
    const third = (
      await member.post(`/api/itinerary/${tripId}`, activity({ title: 'Mawsmai Cave', startTime: null, endTime: null }))
    ).body.data;
    expect([second.order, third.order]).toEqual([1, 2]);
    expect(second.createdBy.name).toBe('Member');

    const reordered = await member.put(`/api/itinerary/${tripId}/reorder`, {
      day: 1,
      orderedIds: [third.id, first.body.data.id, second.id],
    });
    expect(reordered.body.data.map((a: { title: string }) => a.title)).toEqual([
      'Mawsmai Cave',
      'Nohkalikai Falls',
      'Lunch at Orange Roots',
    ]);
    // A stale or tampered id list is refused rather than half-applied.
    expect(
      (await member.put(`/api/itinerary/${tripId}/reorder`, { day: 1, orderedIds: [third.id, second.id] })).status,
    ).toBe(409);

    const edited = await member.patch(`/api/itinerary/${tripId}/${second.id}`, {
      version: second.version,
      title: 'Lunch at Café Cherrapunjee',
      day: 2,
    });
    expect(edited.body.data).toMatchObject({ title: 'Lunch at Café Cherrapunjee', day: 2, order: 0, version: 1 });
    expect(edited.body.data.updatedBy.name).toBe('Member');

    expect((await owner.delete(`/api/itinerary/${tripId}/${third.id}`)).status).toBe(200);
    const list = (await owner.get(`/api/itinerary/${tripId}`)).body.data;
    expect(list.map((a: { day: number; title: string }) => `${a.day}:${a.title}`)).toEqual([
      '1:Nohkalikai Falls',
      '2:Lunch at Café Cherrapunjee',
    ]);
    const history = (await owner.get(`/api/trips/${tripId}/activity?area=ITINERARY`)).body.data.map(
      (h: { summary: string }) => h.summary,
    );
    expect(history[0]).toBe('Removed "Mawsmai Cave" from day 1');
    expect(history).toContain('Added "Nohkalikai Falls" to day 1');
    // Collaborators are told about additions.
    expect(
      (await owner.get('/api/notifications')).body.data.some((n: { type: string }) => n.type === 'ITINERARY_UPDATE'),
    ).toBe(true);
  });

  it('detects conflicting edits instead of silently overwriting', async () => {
    const { owner, members, tripId } = await groupTrip(1);
    const item = (await owner.post(`/api/itinerary/${tripId}`, activity())).body.data;
    const mine = await owner.patch(`/api/itinerary/${tripId}/${item.id}`, {
      version: item.version,
      notes: 'Owner note',
    });
    expect(mine.status).toBe(200);
    const theirs = await members[0]!.patch(`/api/itinerary/${tripId}/${item.id}`, {
      version: item.version,
      notes: 'Member note',
    });
    expect(theirs.status).toBe(409);
    expect(theirs.body.code).toBe('EDIT_CONFLICT');
    expect((await ItineraryItem.findById(item.id))!.notes).toBe('Owner note');
    const retry = await members[0]!.patch(`/api/itinerary/${tripId}/${item.id}`, {
      version: mine.body.data.version,
      notes: 'Merged note',
    });
    expect(retry.status).toBe(200);
  });

  it('validates activities', async () => {
    const { owner, tripId } = await groupTrip(0);
    expect((await owner.post(`/api/itinerary/${tripId}`, activity({ day: 0 }))).status).toBe(400);
    const outside = await owner.post(`/api/itinerary/${tripId}`, activity({ day: 8 })); // 7-day trip
    expect(outside.status).toBe(400);
    expect(outside.body.code).toBe('DAY_OUT_OF_RANGE');
    expect((await owner.post(`/api/itinerary/${tripId}`, activity({ startTime: '25:00' }))).status).toBe(400);
    expect(
      (await owner.post(`/api/itinerary/${tripId}`, activity({ startTime: '14:00', endTime: '09:00' }))).status,
    ).toBe(400);
    expect((await owner.post(`/api/itinerary/${tripId}`, activity({ category: 'NAPPING' }))).status).toBe(400);
    expect((await owner.post(`/api/itinerary/${tripId}`, activity({ title: '' }))).status).toBe(400);
  });

  it('keeps itineraries private: non-members, invitees and public viewers cannot read or write', async () => {
    const owner = await createUser();
    const trip = (await owner.post('/api/trips', tripBody({ visibility: 'PUBLIC' }))).body.data;
    const item = (await owner.post(`/api/itinerary/${trip.id}`, activity())).body.data;
    const stranger = await createUser();
    const invited = await createUser();
    await owner.post(`/api/trip-members/${trip.id}/invite`, { email: invited.email });
    for (const u of [stranger, invited]) {
      const read = await u.get(`/api/itinerary/${trip.id}`);
      expect(read.status).toBe(403);
      expect(read.body.code).toBe('NOT_A_MEMBER');
      expect((await u.post(`/api/itinerary/${trip.id}`, activity())).status).toBe(403);
      expect((await u.patch(`/api/itinerary/${trip.id}/${item.id}`, { version: 0, title: 'Hacked plan' })).status).toBe(
        403,
      );
      expect((await u.delete(`/api/itinerary/${trip.id}/${item.id}`)).status).toBe(403);
      expect((await u.put(`/api/itinerary/${trip.id}/reorder`, { day: 1, orderedIds: [item.id] })).status).toBe(403);
    }
    expect(await ItineraryItem.countDocuments({ trip: trip.id })).toBe(1);
    // An activity id from another trip cannot be edited through a trip you do belong to.
    const other = (await stranger.post('/api/trips', tripBody())).body.data;
    expect(
      (await stranger.patch(`/api/itinerary/${other.id}/${item.id}`, { version: 0, title: 'Sideways' })).status,
    ).toBe(404);
    expect((await stranger.delete(`/api/itinerary/${other.id}/${item.id}`)).status).toBe(404);
  });

  it('lets both travellers of a mutual match plan the shared trip, and nobody after unmatching', async () => {
    const { a, b, tripId, matchId } = await mutualMatch();
    const item = (await a.post(`/api/itinerary/${tripId}`, activity({ title: 'Sunrise hike' }))).body.data;
    expect(
      (await b.patch(`/api/itinerary/${tripId}/${item.id}`, { version: 0, notes: 'I will bring chai' })).status,
    ).toBe(200);
    await a.post(`/api/matches/${matchId}/unmatch`);
    const frozen = await b.post(`/api/itinerary/${tripId}`, activity({ title: 'Too late' }));
    expect(frozen.status).toBe(409);
    expect(frozen.body.code).toBe('TRIP_CLOSED');
  });
});

describe('expenses', () => {
  const expense = (payer: string, participants: string[], overrides: Record<string, unknown> = {}) => ({
    description: 'Homestay, two nights',
    category: 'ACCOMMODATION',
    amountMinor: 900_000,
    currency: 'INR',
    date: day(41),
    payer,
    participants,
    splitMethod: 'EQUAL',
    ...overrides,
  });

  it('computes equal, custom and percentage splits on the server', async () => {
    const { owner, members, tripId } = await groupTrip(2);
    const [m1, m2] = members as [Client, Client];
    const ids = [owner.id, m1.id, m2.id];
    const sorted = [...ids].sort();

    const equal = await owner.post(`/api/expenses/${tripId}`, expense(owner.id, ids, { amountMinor: 1_000_000 }));
    expect(equal.status).toBe(201);
    const shares = equal.body.data.shares;
    expect(shares.reduce((s: number, x: { amountMinor: number }) => s + x.amountMinor, 0)).toBe(1_000_000);
    // 10,000.00 / 3 → 3333.34 + 3333.33 + 3333.33; the extra paisa goes to the lowest id, every time.
    expect(shares).toEqual([
      { user: sorted[0], amountMinor: 333_334 },
      { user: sorted[1], amountMinor: 333_333 },
      { user: sorted[2], amountMinor: 333_333 },
    ]);

    const custom = await m1.post(
      `/api/expenses/${tripId}`,
      expense(m1.id, [owner.id, m1.id], {
        description: 'Cab to Dawki',
        category: 'TRANSPORT',
        amountMinor: 250_000,
        splitMethod: 'CUSTOM',
        customAmounts: { [owner.id]: 100_000, [m1.id]: 150_000 },
      }),
    );
    expect(custom.status).toBe(201);
    expect(custom.body.data.shares.find((s: { user: string }) => s.user === owner.id).amountMinor).toBe(100_000);
    const badCustom = await m1.post(
      `/api/expenses/${tripId}`,
      expense(m1.id, [owner.id, m1.id], {
        amountMinor: 250_000,
        splitMethod: 'CUSTOM',
        customAmounts: { [owner.id]: 100_000, [m1.id]: 100_000 },
      }),
    );
    expect(badCustom.status).toBe(400);
    expect(badCustom.body.code).toBe('INVALID_SPLIT');

    const pct = await m2.post(
      `/api/expenses/${tripId}`,
      expense(m2.id, ids, {
        description: 'Dinner',
        category: 'FOOD',
        amountMinor: 100_001,
        splitMethod: 'PERCENTAGE',
        percentages: { [owner.id]: 50, [m1.id]: 25, [m2.id]: 25 },
      }),
    );
    expect(pct.status).toBe(201);
    const pctShares = Object.fromEntries(
      pct.body.data.shares.map((s: { user: string; amountMinor: number }) => [s.user, s.amountMinor]),
    );
    expect(pctShares[owner.id]! + pctShares[m1.id]! + pctShares[m2.id]!).toBe(100_001);
    expect([50_000, 50_001]).toContain(pctShares[owner.id]);
    expect(pct.body.data.shares.find((s: { user: string }) => s.user === owner.id).percentage).toBe(50);
    const badPct = await m2.post(
      `/api/expenses/${tripId}`,
      expense(m2.id, ids, { splitMethod: 'PERCENTAGE', percentages: { [owner.id]: 50, [m1.id]: 25, [m2.id]: 20 } }),
    );
    expect(badPct.status).toBe(400);
    expect(badPct.body.message).toMatch(/add up to 100/);
  });

  it('ignores client-supplied share amounts', async () => {
    const { owner, members, tripId } = await groupTrip(1);
    const res = await owner.post(`/api/expenses/${tripId}`, {
      ...expense(owner.id, [owner.id, members[0]!.id], { amountMinor: 1000 }),
      shares: [
        { user: owner.id, amountMinor: 0 },
        { user: members[0]!.id, amountMinor: 1000 },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.data.shares.map((s: { amountMinor: number }) => s.amountMinor)).toEqual([500, 500]);
  });

  it('summarises totals, contributions, balances and settlements correctly', async () => {
    const { owner, members, tripId } = await groupTrip(2);
    const [m1, m2] = members as [Client, Client];
    const ids = [owner.id, m1.id, m2.id];
    await owner.post(`/api/expenses/${tripId}`, expense(owner.id, ids, { amountMinor: 900_000 })); // each owes 3,000
    await m1.post(
      `/api/expenses/${tripId}`,
      expense(m1.id, [owner.id, m1.id], { description: 'Fuel', category: 'TRANSPORT', amountMinor: 300_000 }),
    ); // each owes 1,500

    let summary = (await m2.get(`/api/expenses/${tripId}/summary`)).body.data;
    expect(summary.currencies).toHaveLength(1);
    let inr = summary.currencies[0];
    expect(inr).toMatchObject({ currency: 'INR', totalMinor: 1_200_000 });
    expect(inr.paid).toEqual({ [owner.id]: 900_000, [m1.id]: 300_000, [m2.id]: 0 });
    expect(inr.owed).toEqual({ [owner.id]: 450_000, [m1.id]: 450_000, [m2.id]: 300_000 });
    expect(inr.balances).toEqual({ [owner.id]: 450_000, [m1.id]: -150_000, [m2.id]: -300_000 });
    expect(Object.values(inr.balances as Record<string, number>).reduce((s, v) => s + v, 0)).toBe(0);
    expect(inr.suggestedTransfers).toEqual([
      { from: m2.id, to: owner.id, amountMinor: 300_000 },
      { from: m1.id, to: owner.id, amountMinor: 150_000 },
    ]);
    expect(summary.members.map((m: { name: string }) => m.name).sort()).toEqual(['Member', 'Member', 'Owner']);

    // Recording a settlement is bookkeeping only, and the API says so.
    const settle = await m2.post(`/api/expenses/${tripId}/settlements`, {
      from: m2.id,
      to: owner.id,
      amountMinor: 300_000,
      currency: 'INR',
      note: 'UPI',
    });
    expect(settle.status).toBe(201);
    expect(settle.body.message).toMatch(/No money was moved/);
    summary = (await owner.get(`/api/expenses/${tripId}/summary`)).body.data;
    inr = summary.currencies[0];
    expect(inr.balances).toEqual({ [owner.id]: 150_000, [m1.id]: -150_000, [m2.id]: 0 });
    expect(inr.suggestedTransfers).toEqual([{ from: m1.id, to: owner.id, amountMinor: 150_000 }]);
    expect(summary.settlements).toHaveLength(1);
    expect(
      (
        await owner.post(`/api/expenses/${tripId}/settlements`, {
          from: m1.id,
          to: m1.id,
          amountMinor: 1,
          currency: 'INR',
        })
      ).status,
    ).toBe(400);

    await owner.delete(`/api/expenses/${tripId}/settlements/${settle.body.data.id}`);
    expect((await owner.get(`/api/expenses/${tripId}/summary`)).body.data.currencies[0].balances[m2.id]).toBe(-300_000);
  });

  it('never combines currencies and excludes settled expenses from balances', async () => {
    const { owner, members, tripId } = await groupTrip(1);
    const m1 = members[0]!;
    const ids = [owner.id, m1.id];
    const inrExpense = (await owner.post(`/api/expenses/${tripId}`, expense(owner.id, ids, { amountMinor: 400_000 })))
      .body.data;
    await m1.post(
      `/api/expenses/${tripId}`,
      expense(m1.id, ids, { description: 'Airport taxi', amountMinor: 6_000, currency: 'USD' }),
    );
    await m1.post(
      `/api/expenses/${tripId}`,
      expense(m1.id, ids, { description: 'Temple fee', amountMinor: 1_001, currency: 'JPY' }),
    );

    const summary = (await owner.get(`/api/expenses/${tripId}/summary`)).body.data;
    expect(summary.currencies.map((c: { currency: string }) => c.currency)).toEqual(['INR', 'JPY', 'USD']);
    const by = Object.fromEntries(summary.currencies.map((c: { currency: string }) => [c.currency, c]));
    expect(by.INR.balances).toEqual({ [owner.id]: 200_000, [m1.id]: -200_000 });
    expect(by.USD.balances).toEqual({ [owner.id]: -3_000, [m1.id]: 3_000 });
    expect(by.JPY.totalMinor).toBe(1_001);
    expect(Math.abs(by.JPY.balances[owner.id])).toBeGreaterThanOrEqual(500); // odd yen split 501/500
    expect(by.JPY.balances[owner.id] + by.JPY.balances[m1.id]).toBe(0);

    const settled = await m1.patch(`/api/expenses/${tripId}/${inrExpense.id}/settled`, { settled: true });
    expect(settled.body.data.settlementStatus).toBe('SETTLED');
    const after = (await owner.get(`/api/expenses/${tripId}/summary`)).body.data.currencies.find(
      (c: { currency: string }) => c.currency === 'INR',
    );
    expect(after.balances).toEqual({ [owner.id]: 0, [m1.id]: 0 });
    expect(after.totalMinor).toBe(400_000); // still counted as trip spending
    expect(after.suggestedTransfers).toEqual([]);
  });

  it('edits and deletes expenses, recomputing shares and keeping an audit trail', async () => {
    const { owner, members, tripId } = await groupTrip(1);
    const m1 = members[0]!;
    const ids = [owner.id, m1.id];
    const created = (await owner.post(`/api/expenses/${tripId}`, expense(owner.id, ids, { amountMinor: 100_000 }))).body
      .data;
    const updated = await m1.put(
      `/api/expenses/${tripId}/${created.id}`,
      expense(m1.id, ids, { amountMinor: 150_001, description: 'Homestay, corrected' }),
    );
    expect(updated.status).toBe(200);
    expect(updated.body.data.payer.id).toBe(m1.id);
    expect(updated.body.data.shares.map((s: { amountMinor: number }) => s.amountMinor).sort()).toEqual([
      75_000, 75_001,
    ]);
    const list = await owner.get(`/api/expenses/${tripId}`);
    expect(list.body.meta.total).toBe(1);
    expect((await owner.delete(`/api/expenses/${tripId}/${created.id}`)).status).toBe(200);
    expect((await owner.get(`/api/expenses/${tripId}/summary`)).body.data.currencies).toEqual([]);
    const audit = (await owner.get(`/api/trips/${tripId}/activity?area=EXPENSES`)).body.data.map(
      (h: { summary: string }) => h.summary,
    );
    expect(audit).toEqual([
      'Removed "Homestay, corrected" (INR 1,500.01)',
      'Updated "Homestay, corrected" (INR 1,500.01)',
      'Added "Homestay, two nights" (INR 1,000)',
    ]);
  });

  it('validates amounts, currencies and participants', async () => {
    const { owner, members, tripId } = await groupTrip(1);
    const outsider = await createUser();
    const ids = [owner.id, members[0]!.id];
    expect((await owner.post(`/api/expenses/${tripId}`, expense(owner.id, ids, { amountMinor: 0 }))).status).toBe(400);
    expect((await owner.post(`/api/expenses/${tripId}`, expense(owner.id, ids, { amountMinor: 99.5 }))).status).toBe(
      400,
    );
    expect((await owner.post(`/api/expenses/${tripId}`, expense(owner.id, ids, { amountMinor: -500 }))).status).toBe(
      400,
    );
    expect((await owner.post(`/api/expenses/${tripId}`, expense(owner.id, ids, { currency: 'BTC' }))).status).toBe(400);
    expect((await owner.post(`/api/expenses/${tripId}`, expense(owner.id, [], {}))).status).toBe(400);
    expect((await owner.post(`/api/expenses/${tripId}`, expense(owner.id, [owner.id, owner.id], {}))).status).toBe(400);
    const notMember = await owner.post(`/api/expenses/${tripId}`, expense(owner.id, [owner.id, outsider.id], {}));
    expect(notMember.status).toBe(400);
    expect(notMember.body.code).toBe('PARTICIPANT_NOT_MEMBER');
    expect((await owner.post(`/api/expenses/${tripId}`, expense(outsider.id, ids, {}))).body.code).toBe(
      'PAYER_NOT_MEMBER',
    );
    expect(await Expense.countDocuments({ trip: tripId })).toBe(0);
  });

  it('enforces trip membership on every expense endpoint', async () => {
    const { owner, members, tripId } = await groupTrip(1);
    const ids = [owner.id, members[0]!.id];
    const created = (await owner.post(`/api/expenses/${tripId}`, expense(owner.id, ids))).body.data;
    const stranger = await createUser();
    const calls = [
      stranger.get(`/api/expenses/${tripId}`),
      stranger.get(`/api/expenses/${tripId}/summary`),
      stranger.post(`/api/expenses/${tripId}`, expense(owner.id, ids)),
      stranger.put(`/api/expenses/${tripId}/${created.id}`, expense(owner.id, ids, { amountMinor: 1 })),
      stranger.patch(`/api/expenses/${tripId}/${created.id}/settled`, { settled: true }),
      stranger.delete(`/api/expenses/${tripId}/${created.id}`),
      stranger.post(`/api/expenses/${tripId}/settlements`, {
        from: ids[0],
        to: ids[1],
        amountMinor: 1,
        currency: 'INR',
      }),
    ];
    for (const res of await Promise.all(calls)) expect(res.status).toBe(404); // private trip: indistinguishable from missing
    const stored = (await Expense.findById(created.id))!;
    expect(stored.amountMinor).toBe(900_000);
    expect(stored.settlementStatus).toBe('OPEN');
    // A removed member loses access immediately.
    await owner.delete(`/api/trip-members/${tripId}/members/${members[0]!.id}`);
    expect((await members[0]!.get(`/api/expenses/${tripId}/summary`)).status).toBe(404);
  });
});
