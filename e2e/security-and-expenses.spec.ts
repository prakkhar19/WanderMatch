import { expect, test } from '@playwright/test';
import { ApiUser, day, matchRequest, testApi, uniquePlace } from './helpers';

/**
 * Flows E (security) and F (expenses) are verified against the real running
 * API over HTTP — the layer that must hold no matter what any client does.
 */
test.describe('E. Security', () => {
  test('unauthenticated users cannot access protected resources', async () => {
    const guest = await ApiUser.guest();
    for (const url of [
      '/api/auth/me',
      '/api/trips',
      '/api/matches',
      '/api/chat/conversations',
      '/api/notifications',
      '/api/profiles/me/dashboard',
      '/api/admin/users',
    ]) {
      expect((await guest.get(url)).status(), url).toBe(401);
    }
    expect((await guest.post('/api/trips', { title: 'Nope' })).status()).toBe(401);
    // State-changing requests without a CSRF token are refused outright.
    expect((await guest.ctx.post('/api/auth/logout')).status()).toBe(403);
  });

  test('unrelated users cannot access private trips, itineraries or expenses', async () => {
    const owner = await ApiUser.create('Olive Owner');
    const stranger = await ApiUser.create('Sam Stranger');
    const trip = (
      await (
        await owner.post('/api/trips', {
          title: 'Private plans',
          destination: 'Hampi',
          country: 'India',
          startDate: day(20),
          endDate: day(24),
          type: 'SOLO',
          maxTravelers: 1,
        })
      ).json()
    ).data;
    for (const url of [
      `/api/trips/${trip.id}`,
      `/api/itinerary/${trip.id}`,
      `/api/expenses/${trip.id}`,
      `/api/expenses/${trip.id}/summary`,
      `/api/trips/${trip.id}/activity`,
    ]) {
      expect((await stranger.get(url)).status(), url).toBe(404);
    }
    expect((await stranger.patch(`/api/trips/${trip.id}`, { title: 'Taken over' })).status()).toBe(404);
    expect((await stranger.delete(`/api/trips/${trip.id}`)).status()).toBe(404);
    expect((await owner.json(`/api/trips/${trip.id}`)).title).toBe('Private plans');
  });

  test('non-participants cannot access match chats; blocked users cannot keep communicating', async () => {
    const place = uniquePlace();
    const a = await ApiUser.create('Asha Alpha');
    const b = await ApiUser.create('Bela Beta');
    const outsider = await ApiUser.create('Omar Outsider');
    await a.post('/api/matching/requests', matchRequest(place));
    const matchId = (await (await b.post('/api/matching/requests', matchRequest(place))).json()).data.match.id;
    await a.post(`/api/matches/${matchId}/decision`, { decision: 'ACCEPT' });
    await b.post(`/api/matches/${matchId}/decision`, { decision: 'ACCEPT' });
    expect((await a.post(`/api/chat/${matchId}/messages`, { content: 'Hello!' })).status()).toBe(201);

    expect((await outsider.get(`/api/matches/${matchId}`)).status()).toBe(404);
    expect((await outsider.get(`/api/chat/${matchId}/messages`)).status()).toBe(404);
    expect((await outsider.post(`/api/chat/${matchId}/messages`, { content: 'Let me in' })).status()).toBe(404);

    expect((await b.post(`/api/users/${a.id}/block`)).status()).toBe(200);
    expect((await a.post(`/api/chat/${matchId}/messages`, { content: 'Still there?' })).status()).toBe(403);
    expect((await b.post(`/api/chat/${matchId}/messages`, { content: 'No' })).status()).toBe(403);
    expect((await a.get(`/api/chat/${matchId}/messages`)).status()).toBe(403);
  });

  test('ordinary users cannot access admin APIs; suspended accounts are locked out', async () => {
    const user = await ApiUser.create('Uma User');
    const admin = await ApiUser.create('Adi Admin');
    expect((await testApi('make-admin', { email: admin.email })).status).toBe(200);

    for (const url of ['/api/admin/overview', '/api/admin/users', '/api/admin/reports', '/api/admin/audit-logs']) {
      expect((await user.get(url)).status(), url).toBe(403);
    }
    expect(
      (
        await user.patch(`/api/admin/users/${admin.id}/status`, { status: 'BANNED', reason: 'Trying my luck' })
      ).status(),
    ).toBe(403);
    expect((await admin.get('/api/admin/overview')).status()).toBe(200);

    expect(
      (
        await admin.patch(`/api/admin/users/${user.id}/status`, { status: 'SUSPENDED', reason: 'E2E suspension check' })
      ).status(),
    ).toBe(200);
    expect((await user.get('/api/auth/me')).status()).toBe(401);
    expect((await user.get('/api/trips')).status()).toBe(401);
    const relogin = await ApiUser.guest();
    const res = await relogin.post('/api/auth/login', { email: user.email, password: 'Travel@123' });
    expect(res.status()).toBe(403);
    expect((await res.json()).code).toBe('ACCOUNT_SUSPENDED');
  });
});

test.describe('F. Expenses', () => {
  test('equal, custom and percentage splits, rounding and settlements are computed correctly', async () => {
    const owner = await ApiUser.create('Esha Owner');
    const m1 = await ApiUser.create('Milan One');
    const m2 = await ApiUser.create('Mira Two');
    const trip = (
      await (
        await owner.post('/api/trips', {
          title: 'Split test',
          destination: 'Goa',
          country: 'India',
          startDate: day(30),
          endDate: day(34),
          type: 'GROUP',
          maxTravelers: 3,
        })
      ).json()
    ).data;
    for (const m of [m1, m2]) {
      await owner.post(`/api/trip-members/${trip.id}/invite`, { email: m.email });
      expect((await m.post(`/api/trip-members/${trip.id}/respond`, { accept: true })).status()).toBe(200);
    }
    const ids = [owner.id, m1.id, m2.id];
    const base = { category: 'FOOD', currency: 'INR', date: day(31) };

    // 1) Add an expense with an equal split that does not divide evenly: 100.00 / 3.
    const equal = await (
      await owner.post(`/api/expenses/${trip.id}`, {
        ...base,
        description: 'Dinner',
        amountMinor: 10_000,
        payer: owner.id,
        participants: ids,
        splitMethod: 'EQUAL',
      })
    ).json();
    const equalShares: number[] = equal.data.shares.map((s: { amountMinor: number }) => s.amountMinor);
    expect([...equalShares].sort((x, y) => y - x)).toEqual([3334, 3333, 3333]);
    expect(equalShares.reduce((s, v) => s + v, 0)).toBe(10_000);

    // 2) Custom split must add up exactly.
    const bad = await m1.post(`/api/expenses/${trip.id}`, {
      ...base,
      description: 'Taxi',
      amountMinor: 9_000,
      payer: m1.id,
      participants: [owner.id, m1.id],
      splitMethod: 'CUSTOM',
      customAmounts: { [owner.id]: 5_000, [m1.id]: 3_000 },
    });
    expect(bad.status()).toBe(400);
    expect((await bad.json()).code).toBe('INVALID_SPLIT');
    expect(
      (
        await m1.post(`/api/expenses/${trip.id}`, {
          ...base,
          description: 'Taxi',
          amountMinor: 9_000,
          payer: m1.id,
          participants: [owner.id, m1.id],
          splitMethod: 'CUSTOM',
          customAmounts: { [owner.id]: 6_000, [m1.id]: 3_000 },
        })
      ).status(),
    ).toBe(201);

    // 3) Percentage split with awkward rounding still sums to the total.
    const pct = await (
      await m2.post(`/api/expenses/${trip.id}`, {
        ...base,
        description: 'Boat',
        amountMinor: 10_001,
        payer: m2.id,
        participants: ids,
        splitMethod: 'PERCENTAGE',
        percentages: { [owner.id]: 33.33, [m1.id]: 33.33, [m2.id]: 33.34 },
      })
    ).json();
    expect(pct.data.shares.reduce((s: number, x: { amountMinor: number }) => s + x.amountMinor, 0)).toBe(10_001);

    // 4) Balances: total, zero-sum, and transfers that clear every debt.
    const summary = await owner.json(`/api/expenses/${trip.id}/summary`);
    const inr = summary.currencies[0];
    expect(summary.currencies).toHaveLength(1);
    expect(inr.totalMinor).toBe(29_001);
    const balances = inr.balances as Record<string, number>;
    expect(Object.values(balances).reduce((s, v) => s + v, 0)).toBe(0);
    for (const id of ids) expect(balances[id]).toBe(inr.paid[id] - inr.owed[id]);
    const after = { ...balances };
    for (const t of inr.suggestedTransfers as { from: string; to: string; amountMinor: number }[]) {
      after[t.from]! += t.amountMinor;
      after[t.to]! -= t.amountMinor;
    }
    expect(Object.values(after).every((v) => v === 0)).toBe(true);

    // 5) Recording every suggested settlement leaves everyone square.
    for (const t of inr.suggestedTransfers) {
      expect((await owner.post(`/api/expenses/${trip.id}/settlements`, { ...t, currency: 'INR' })).status()).toBe(201);
    }
    const settled = (await owner.json(`/api/expenses/${trip.id}/summary`)).currencies[0];
    expect(Object.values(settled.balances as Record<string, number>).every((v) => v === 0)).toBe(true);
    expect(settled.suggestedTransfers).toEqual([]);
  });
});
