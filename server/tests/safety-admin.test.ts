import { describe, expect, it } from 'vitest';
import { AuditLog, Match, MatchRequest, Report, User } from '../src/models';
import { anonymizeDueAccounts } from '../src/services/account.service';
import { clearOutbox, getOutbox } from '../src/services/email.service';
import { PASSWORD, anonymous, createUser, requestBody, tripBody, uniquePlace } from './helpers/api';
import { mutualMatch } from './helpers/match';

describe('blocking', () => {
  it('ends active matches, hides trips and profiles both ways, and can be undone', async () => {
    const { a, b, matchId } = await mutualMatch();
    const trip = (await a.post('/api/trips', tripBody({ visibility: 'PUBLIC', title: 'Blocktest public trip' }))).body
      .data;
    expect((await b.get(`/api/trips/${trip.id}`)).status).toBe(200);

    expect((await b.post(`/api/users/${b.id}/block`)).status).toBe(400);
    expect((await b.post(`/api/users/${a.id}/block`)).status).toBe(200);
    expect((await b.post(`/api/users/${a.id}/block`)).status).toBe(200); // idempotent
    expect((await Match.findById(matchId))!.status).toBe('CANCELLED');
    expect((await b.get(`/api/trips/${trip.id}`)).status).toBe(404);
    expect((await b.get('/api/trips/discover?q=Blocktest')).body.data).toEqual([]);
    expect((await a.get(`/api/users/${b.id}`)).status).toBe(404);
    expect((await b.get(`/api/users/${a.id}`)).body.data.blockedByMe).toBe(true);
    // Trip invitations between blocked people silently go nowhere.
    const group = (await a.post('/api/trips', tripBody())).body.data;
    await a.post(`/api/trip-members/${group.id}/invite`, { email: b.email });
    expect((await b.get('/api/trips/invitations')).body.data).toEqual([]);

    expect((await b.delete(`/api/users/${a.id}/block`)).status).toBe(200);
    expect((await a.get(`/api/users/${b.id}`)).status).toBe(200);
    expect((await b.get('/api/users/me/blocked')).body.data).toEqual([]);
    // Unblocking does not resurrect the ended match.
    expect((await Match.findById(matchId))!.status).toBe('CANCELLED');
  });
});

describe('reporting', () => {
  it('files reports on users, trips, matches and messages without revealing the reporter', async () => {
    const { a, b, matchId } = await mutualMatch();
    const message = (await b.post(`/api/chat/${matchId}/messages`, { content: 'Send me your card number' })).body.data;
    const trip = (await b.post('/api/trips', tripBody({ visibility: 'PUBLIC' }))).body.data;

    const reports = await Promise.all([
      a.post('/api/reports', {
        targetType: 'USER',
        targetId: b.id,
        reason: 'FAKE_PROFILE',
        description: 'Photos look stolen',
      }),
      a.post('/api/reports', { targetType: 'MESSAGE', targetId: message.id, reason: 'MONEY_REQUEST' }),
      a.post('/api/reports', { targetType: 'MATCH', targetId: matchId, reason: 'SAFETY_CONCERN' }),
      a.post('/api/reports', { targetType: 'TRIP', targetId: trip.id, reason: 'SPAM_OR_SCAM' }),
    ]);
    expect(reports.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(reports[0]!.body.message).toMatch(/not told who reported/);
    const stored = await Report.find({ reporter: a.id });
    expect(stored.every((r) => String(r.reportedUser) === b.id && r.status === 'PENDING')).toBe(true);
    expect(stored.find((r) => r.targetType === 'MESSAGE')!.targetPreview).toContain('card number');

    const dupe = await a.post('/api/reports', { targetType: 'USER', targetId: b.id, reason: 'OTHER' });
    expect(dupe.status).toBe(409);
    // The reported person gets no notification and no way to list reports about them.
    expect(
      (await b.get('/api/notifications')).body.data.every((n: { title: string }) => !/report/i.test(n.title)),
    ).toBe(true);
    expect((await b.get('/api/admin/reports')).status).toBe(403);
  });

  it('only accepts reports about content the reporter can actually see', async () => {
    const { a, b, matchId } = await mutualMatch();
    const message = (await a.post(`/api/chat/${matchId}/messages`, { content: 'private words' })).body.data;
    const outsider = await createUser();
    expect(
      (await outsider.post('/api/reports', { targetType: 'MESSAGE', targetId: message.id, reason: 'HARASSMENT' }))
        .status,
    ).toBe(404);
    expect(
      (await outsider.post('/api/reports', { targetType: 'MATCH', targetId: matchId, reason: 'HARASSMENT' })).status,
    ).toBe(404);
    expect(
      (await a.post('/api/reports', { targetType: 'MESSAGE', targetId: message.id, reason: 'HARASSMENT' })).status,
    ).toBe(400); // own message
    expect((await a.post('/api/reports', { targetType: 'USER', targetId: a.id, reason: 'OTHER' })).status).toBe(400);
    expect((await b.post('/api/reports', { targetType: 'USER', targetId: a.id, reason: 'NOT_A_REASON' })).status).toBe(
      400,
    );
    expect(
      (await (await anonymous()).post('/api/reports', { targetType: 'USER', targetId: a.id, reason: 'OTHER' })).status,
    ).toBe(401);
  });

  it('automatically suspends an account reported by several different travellers', async () => {
    const target = await createUser();
    await target.post('/api/matching/requests', requestBody(uniquePlace()));
    const reporters = await Promise.all([createUser(), createUser(), createUser()]);
    for (const [i, r] of reporters.entries()) {
      await r.post('/api/reports', { targetType: 'USER', targetId: target.id, reason: 'HARASSMENT' });
      expect((await User.findById(target.id))!.status).toBe(i < 2 ? 'ACTIVE' : 'SUSPENDED');
    }
    expect((await target.get('/api/auth/me')).status).toBe(401); // sessions were revoked
    expect(await MatchRequest.countDocuments({ user: target.id, open: true })).toBe(0);
    const log = await AuditLog.findOne({ action: 'user.auto_suspend', targetId: target.id });
    expect(log!.actor).toBeNull();
  });

  it('accepts contact form messages from guests', async () => {
    const guest = await anonymous();
    const res = await guest.post('/api/reports/contact', {
      name: 'Curious Person',
      email: 'curious@example.com',
      subject: 'Partnerships',
      message: 'Hello, I would like to know more about WanderMatch.',
    });
    expect(res.status).toBe(201);
    expect(
      (await guest.post('/api/reports/contact', { name: 'X', email: 'nope', subject: '', message: 'short' })).status,
    ).toBe(400);
  });
});

describe('admin', () => {
  it('protects every admin endpoint from ordinary users and guests', async () => {
    const user = await createUser();
    const guest = await anonymous();
    const target = await createUser();
    const gets = [
      '/api/admin/overview',
      '/api/admin/analytics',
      '/api/admin/users',
      `/api/admin/users/${target.id}`,
      '/api/admin/trips',
      '/api/admin/matches',
      '/api/admin/reports',
      '/api/admin/audit-logs',
    ];
    for (const url of gets) {
      const res = await user.get(url);
      expect(res.status, url).toBe(403);
      expect(res.body.code).toBe('ADMIN_ONLY');
      expect((await guest.get(url)).status, url).toBe(401);
    }
    const write = await user.patch(`/api/admin/users/${target.id}/status`, {
      status: 'BANNED',
      reason: 'Because I can',
    });
    expect(write.status).toBe(403);
    expect((await User.findById(target.id))!.status).toBe('ACTIVE');
    expect(await AuditLog.countDocuments({ targetId: target.id })).toBe(0);
  });

  it('reports real metrics from the database', async () => {
    const admin = await createUser({ admin: true });
    await mutualMatch();
    await (await createUser()).post('/api/trips', tripBody({ status: 'OPEN' }));
    const overview = (await admin.get('/api/admin/overview')).body.data;
    expect(overview.users).toBe(await User.countDocuments({}));
    expect(overview.successfulMatches).toBe(await Match.countDocuments({ status: 'MUTUALLY_ACCEPTED' }));
    expect(overview.trips).toBeGreaterThanOrEqual(4);
    expect(overview.trends).toHaveLength(14);
    expect(overview.trends.at(-1).signups).toBeGreaterThan(0);
    const analytics = (await admin.get('/api/admin/analytics')).body.data;
    expect(
      analytics.matchesByStatus.find((m: { key: string }) => m.key === 'MUTUALLY_ACCEPTED').count,
    ).toBeGreaterThanOrEqual(1);
    expect(analytics.acceptanceRate).toBeGreaterThan(0);
    const matches = await admin.get('/api/admin/matches?status=MUTUALLY_ACCEPTED');
    expect(matches.body.data[0].participants).toHaveLength(2);
  });

  it('suspends, bans and restores accounts with an audit trail, and suspension takes effect immediately', async () => {
    const admin = await createUser({ admin: true });
    const { a, b, matchId } = await mutualMatch();
    clearOutbox();

    const found = await admin.get(`/api/admin/users?q=${encodeURIComponent(a.email)}`);
    expect(found.body.data).toHaveLength(1);
    expect(found.body.data[0]).toMatchObject({ id: a.id, status: 'ACTIVE' });
    expect((await admin.patch(`/api/admin/users/${a.id}/status`, { status: 'SUSPENDED', reason: '' })).status).toBe(
      400,
    );

    const suspended = await admin.patch(`/api/admin/users/${a.id}/status`, {
      status: 'SUSPENDED',
      reason: 'Harassment reported by several users',
    });
    expect(suspended.status).toBe(200);
    expect(suspended.body.data).toMatchObject({
      status: 'SUSPENDED',
      statusReason: 'Harassment reported by several users',
    });
    // Existing session is dead, sign-in is refused, matching and chat are closed.
    expect((await a.get('/api/auth/me')).status).toBe(401);
    const login = await (await anonymous()).post('/api/auth/login', { email: a.email, password: PASSWORD });
    expect(login.status).toBe(403);
    expect(login.body.code).toBe('ACCOUNT_SUSPENDED');
    expect((await Match.findById(matchId))!.status).toBe('CANCELLED');
    expect((await b.post(`/api/chat/${matchId}/messages`, { content: 'hello?' })).status).toBe(403);
    expect(await MatchRequest.countDocuments({ user: a.id, open: true })).toBe(0);
    expect(getOutbox().some((m) => m.to === a.email && /suspended/i.test(m.subject))).toBe(true);

    expect(
      (await admin.patch(`/api/admin/users/${a.id}/status`, { status: 'BANNED', reason: 'Repeat offence' })).body.data
        .status,
    ).toBe('BANNED');
    expect((await (await anonymous()).post('/api/auth/login', { email: a.email, password: PASSWORD })).body.code).toBe(
      'ACCOUNT_BANNED',
    );
    expect(
      (await admin.patch(`/api/admin/users/${a.id}/status`, { status: 'ACTIVE', reason: 'Appeal upheld' })).body.data
        .status,
    ).toBe('ACTIVE');
    expect((await (await anonymous()).post('/api/auth/login', { email: a.email, password: PASSWORD })).status).toBe(
      200,
    );

    const actions = (await admin.get('/api/admin/audit-logs')).body.data
      .filter((l: { targetId: string }) => l.targetId === a.id)
      .map((l: { action: string }) => l.action);
    expect(actions).toEqual(['user.restore', 'user.banned', 'user.suspended']);
    // Guard rails: admins cannot moderate themselves or other admins.
    expect(
      (await admin.patch(`/api/admin/users/${admin.id}/status`, { status: 'SUSPENDED', reason: 'Self test' })).status,
    ).toBe(400);
    const otherAdmin = await createUser({ admin: true });
    expect(
      (await admin.patch(`/api/admin/users/${otherAdmin.id}/status`, { status: 'BANNED', reason: 'Power struggle' }))
        .status,
    ).toBe(403);
  });

  it('moderates trips and resolves reports', async () => {
    const admin = await createUser({ admin: true });
    const owner = await createUser();
    const reporter = await createUser();
    const trip = (await owner.post('/api/trips', tripBody({ visibility: 'PUBLIC', title: 'Modtest suspicious trip' })))
      .body.data;
    await reporter.post('/api/reports', {
      targetType: 'TRIP',
      targetId: trip.id,
      reason: 'SPAM_OR_SCAM',
      description: 'Asks for deposits',
    });

    const queue = (await admin.get('/api/admin/reports?status=PENDING')).body.data;
    const report = queue.find((r: { targetId: string }) => r.targetId === trip.id);
    expect(report).toMatchObject({ targetType: 'TRIP', reason: 'SPAM_OR_SCAM', status: 'PENDING' });
    expect(report.reporter.email).toBe(reporter.email); // visible to admins only
    expect(report.reportedUser.email).toBe(owner.email);

    const assigned = await admin.patch(`/api/admin/reports/${report.id}`, {
      assignToMe: true,
      note: 'Checking the listing',
    });
    expect(assigned.body.data).toMatchObject({ status: 'IN_REVIEW' });
    expect(assigned.body.data.assignedTo.id).toBe(admin.id);
    expect(assigned.body.data.adminNotes[0].note).toBe('Checking the listing');
    expect((await admin.patch(`/api/admin/reports/${report.id}`, { status: 'RESOLVED' })).body.code).toBe(
      'RESOLUTION_REQUIRED',
    );

    expect(
      (await admin.patch(`/api/admin/trips/${trip.id}/moderation`, { hidden: true, reason: 'Solicits deposits' }))
        .status,
    ).toBe(200);
    expect((await reporter.get(`/api/trips/${trip.id}`)).status).toBe(404);
    expect((await reporter.get('/api/trips/discover?q=Modtest')).body.data).toEqual([]);
    expect((await owner.get(`/api/trips/${trip.id}`)).body.data.hiddenByModeration).toBe(true);
    expect((await owner.get('/api/notifications')).body.data[0]).toMatchObject({ type: 'SAFETY_ALERT' });
    expect((await admin.get('/api/admin/trips?status=HIDDEN')).body.data.map((t: { id: string }) => t.id)).toContain(
      trip.id,
    );

    const resolved = await admin.patch(`/api/admin/reports/${report.id}`, {
      status: 'RESOLVED',
      resolution: 'Trip hidden from discovery',
    });
    expect(resolved.body.data).toMatchObject({ status: 'RESOLVED', resolution: 'Trip hidden from discovery' });
    const actions = (await AuditLog.find({ actor: admin.id }).sort({ createdAt: 1 })).map((l) => l.action);
    expect(actions).toEqual(['report.update', 'trip.hide', 'report.update']);
  });
});

describe('data retention', () => {
  it('anonymises accounts once the deletion grace period has passed', async () => {
    const u = await createUser({ name: 'Leaving Soon' });
    await u.patch('/api/profiles/me', { bio: 'Personal details', city: 'Kochi' });
    await u.post('/api/auth/delete-account', { password: PASSWORD });
    expect(await anonymizeDueAccounts()).toBe(0); // still inside the grace period
    expect((await User.findById(u.id))!.name).toBe('Leaving Soon');
    await User.updateOne({ _id: u.id }, { $set: { 'deletion.requestedAt': new Date(Date.now() - 31 * 86_400_000) } });
    expect(await anonymizeDueAccounts()).toBe(1);
    const after = (await User.findById(u.id))!;
    expect(after).toMatchObject({ name: 'Deleted traveller', status: 'DELETED', avatarUrl: null });
    expect(after.email).toBe(`deleted-${u.id}@deleted.invalid`);
    expect(after.profile?.bio ?? '').toBe('');
    expect(after.profile?.city ?? '').toBe('');
    expect((await (await anonymous()).post('/api/auth/login', { email: u.email, password: PASSWORD })).status).toBe(
      401,
    );
  });
});
