import { describe, expect, it } from 'vitest';
import { Session, User } from '../src/models';
import { clearOutbox, getOutbox } from '../src/services/email.service';
import request from 'supertest';
import { Client, PASSWORD, anonymous, app, createUser } from './helpers/api';

const valid = (email: string) => ({
  name: 'Asha Rao',
  email,
  password: PASSWORD,
  dateOfBirth: '1997-03-02',
  acceptTerms: true,
});
const tokenFromOutbox = (to: string, part: string) => {
  const mail = getOutbox().find((m) => m.to === to && m.links[0]?.includes(part));
  return mail!.links[0]!.split('/').pop()!;
};

describe('CSRF protection', () => {
  it('rejects state-changing requests without a valid token', async () => {
    const c = await anonymous();
    const res = await c.agent.post('/api/auth/login').send({ email: 'a@b.co', password: 'x' });
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ success: false, code: 'CSRF_INVALID' });
    const forged = await c.agent
      .post('/api/auth/login')
      .set('x-csrf-token', 'abc.def')
      .send({ email: 'a@b.co', password: 'x' });
    expect(forged.status).toBe(403);
  });
  it('rejects a token issued for a different browser', async () => {
    const a = await anonymous();
    const b = await anonymous();
    const res = await b.agent
      .post('/api/auth/login')
      .set('x-csrf-token', a.csrf)
      .send({ email: 'a@b.co', password: 'x' });
    expect(res.status).toBe(403);
  });
});

describe('registration', () => {
  it('creates an account, sets HTTP-only cookies and never returns secrets', async () => {
    const c = await anonymous();
    const res = await c.post('/api/auth/register', valid('asha@example.com'));
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({
      email: 'asha@example.com',
      role: 'USER',
      emailVerified: false,
      onboardingCompleted: false,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    const access = cookies.find((x) => x.startsWith('wm_at='))!;
    const refresh = cookies.find((x) => x.startsWith('wm_rt='))!;
    expect(access).toMatch(/HttpOnly/i);
    expect(access).toMatch(/SameSite=Lax/i);
    expect(refresh).toMatch(/HttpOnly/i);
    expect(refresh).toMatch(/Path=\/api\/auth/);
    const stored = await User.findOne({ email: 'asha@example.com' }).select('+passwordHash');
    expect(stored!.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(stored!.passwordHash).not.toContain(PASSWORD);
  });

  it('enforces the 18+ rule on the server', async () => {
    const c = await anonymous();
    const year = new Date().getUTCFullYear() - 17;
    const res = await c.post('/api/auth/register', { ...valid('kid@example.com'), dateOfBirth: `${year}-06-01` });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.message).toMatch(/at least 18/);
    expect(await User.exists({ email: 'kid@example.com' })).toBeNull();
  });

  it('validates input and requires accepting the terms', async () => {
    const c = await anonymous();
    expect((await c.post('/api/auth/register', { ...valid('x@example.com'), acceptTerms: false })).status).toBe(400);
    expect((await c.post('/api/auth/register', { ...valid('x@example.com'), password: 'short' })).status).toBe(400);
    expect((await c.post('/api/auth/register', { ...valid('not-an-email') })).status).toBe(400);
  });

  it('rejects duplicate emails (case-insensitively)', async () => {
    const c = await anonymous();
    await c.post('/api/auth/register', valid('dupe@example.com'));
    const again = await (await anonymous()).post('/api/auth/register', valid('DUPE@example.com'));
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('EMAIL_TAKEN');
  });

  it('ignores attempts to self-assign a role, status or verification', async () => {
    const c = await anonymous();
    const res = await c.post('/api/auth/register', {
      ...valid('sneaky@example.com'),
      role: 'ADMIN',
      emailVerified: true,
      status: 'ACTIVE',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ role: 'USER', emailVerified: false });
    const viaProfile = await c.patch('/api/profiles/me', { name: 'Sneaky Person', role: 'ADMIN' });
    expect(viaProfile.status).toBe(200);
    expect((await User.findOne({ email: 'sneaky@example.com' }))!.role).toBe('USER');
  });

  it('rejects MongoDB operator injection', async () => {
    const c = await anonymous();
    const res = await c.post('/api/auth/login', { email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('UNSAFE_INPUT');
  });
});

describe('email verification', () => {
  it('verifies with the emailed single-use token and reports the dev-outbox fallback honestly', async () => {
    clearOutbox();
    const c = await anonymous();
    const reg = await c.post('/api/auth/register', valid('verify@example.com'));
    expect(reg.body.data.emailDelivery).toBe('dev-outbox');
    expect(reg.body.message).toMatch(/not configured/i);
    const token = tokenFromOutbox('verify@example.com', '/verify-email/');
    expect((await c.post('/api/auth/verify-email', { token: 'x'.repeat(40) })).status).toBe(400);
    const ok = await c.post('/api/auth/verify-email', { token });
    expect(ok.status).toBe(200);
    expect((await c.get('/api/auth/me')).body.data.user.emailVerified).toBe(true);
    const reuse = await c.post('/api/auth/verify-email', { token });
    expect(reuse.status).toBe(400);
    expect(reuse.body.code).toBe('TOKEN_INVALID');
  });

  it('blocks stranger-facing features until the email is verified', async () => {
    const u = await createUser({ verified: false });
    const res = await u.get('/api/matching/requests');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
  });
});

describe('login, sessions and logout', () => {
  it('signs in with correct credentials and rejects wrong ones identically', async () => {
    const u = await createUser();
    const c = await anonymous();
    const wrong = await c.post('/api/auth/login', { email: u.email, password: 'Wrong@12345' });
    const unknown = await c.post('/api/auth/login', { email: 'nobody@example.com', password: 'Wrong@12345' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.message).toBe(unknown.body.message);
    const ok = await c.post('/api/auth/login', { email: u.email.toUpperCase(), password: PASSWORD });
    expect(ok.status).toBe(200);
    expect((await c.get('/api/auth/me')).body.data.user.email).toBe(u.email);
  });

  it('requires authentication for protected resources', async () => {
    const c = await anonymous();
    for (const url of [
      '/api/auth/me',
      '/api/trips',
      '/api/profiles/me',
      '/api/matches',
      '/api/chat/conversations',
      '/api/notifications',
      '/api/admin/overview',
    ]) {
      const res = await c.get(url);
      expect(res.status, url).toBe(401);
      expect(res.body.code).toBe('UNAUTHENTICATED');
    }
  });

  it('logout revokes the session on the server, not just the cookie', async () => {
    const u = await createUser();
    const stolenCookie = u.cookie;
    expect((await u.post('/api/auth/logout')).status).toBe(200);
    expect((await u.get('/api/auth/me')).status).toBe(401);
    // Replaying the old access cookie must fail too.
    const replay = await (await anonymous()).agent.get('/api/auth/me').set('Cookie', stolenCookie);
    expect(replay.status).toBe(401);
  });

  it('rotates refresh tokens and revokes the session when an old one is reused', async () => {
    const u = await createUser();
    const original = u.cookie.split('; ').find((x) => x.startsWith('wm_rt='))!;
    const first = await u.post('/api/auth/refresh');
    expect(first.status).toBe(200);
    const rotated = ([] as string[])
      .concat(first.headers['set-cookie'] ?? [])
      .find((x) => x.startsWith('wm_rt='))!
      .split(';')[0]!;
    expect(rotated).not.toBe(original);
    expect((await u.get('/api/auth/me')).status).toBe(200);

    // Simulate the grace window having passed, then replay the ORIGINAL token (as a thief would).
    await Session.updateMany({ user: u.id }, { $set: { rotatedAt: new Date(Date.now() - 60_000) } });
    const replay = await request(app)
      .post('/api/auth/refresh')
      .set('x-csrf-token', u.csrf)
      .set('Cookie', `${original}; ${u.csrfCookie}`);
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('SESSION_EXPIRED');
    // Reuse detection killed the whole session, so even the legitimate holder is signed out.
    expect((await u.get('/api/auth/me')).status).toBe(401);
  });

  it('refuses refresh without a token', async () => {
    const c = await anonymous();
    expect((await c.post('/api/auth/refresh')).status).toBe(401);
  });
});

describe('password reset and change', () => {
  it('resets the password with an emailed token and signs out every session', async () => {
    const u = await createUser();
    clearOutbox();
    const c = await anonymous();
    const unknown = await c.post('/api/auth/forgot-password', { email: 'ghost@example.com' });
    const known = await c.post('/api/auth/forgot-password', { email: u.email });
    expect(unknown.status).toBe(200);
    expect(known.body.message).toBe(unknown.body.message); // no account enumeration
    expect(getOutbox().filter((m) => m.to === 'ghost@example.com')).toHaveLength(0);

    const token = tokenFromOutbox(u.email, '/reset-password/');
    expect((await c.post('/api/auth/reset-password', { token, password: 'weak' })).status).toBe(400);
    expect((await c.post('/api/auth/reset-password', { token, password: 'Brand@New456' })).status).toBe(200);
    expect((await c.post('/api/auth/reset-password', { token, password: 'Another@789' })).status).toBe(400);
    expect((await u.get('/api/auth/me')).status).toBe(401);
    expect((await c.post('/api/auth/login', { email: u.email, password: PASSWORD })).status).toBe(401);
    expect((await c.post('/api/auth/login', { email: u.email, password: 'Brand@New456' })).status).toBe(200);
  });

  it('changes the password only with the current one and signs out other devices', async () => {
    const u = await createUser();
    const other = await new Client().init();
    await other.post('/api/auth/login', { email: u.email, password: PASSWORD });
    expect(
      (await u.post('/api/auth/change-password', { currentPassword: 'Nope@12345', newPassword: 'Fresh@Pass99' }))
        .status,
    ).toBe(400);
    expect(
      (await u.post('/api/auth/change-password', { currentPassword: PASSWORD, newPassword: 'Fresh@Pass99' })).status,
    ).toBe(200);
    expect((await u.get('/api/auth/me')).status).toBe(200);
    expect((await other.get('/api/auth/me')).status).toBe(401);
  });
});

describe('onboarding, profile and account status', () => {
  it('completes onboarding and edits the profile', async () => {
    const u = await createUser();
    const res = await u.patch('/api/profiles/me', {
      bio: 'Slow traveller and chai enthusiast',
      city: 'Pune',
      country: 'India',
      languages: ['English', 'Hindi', 'Marathi'],
      interests: ['trekking', 'food', 'photography'],
      travelStyle: 'relaxed-explorer',
      budgetMinMinor: 1_500_000,
      budgetMaxMinor: 4_000_000,
      currency: 'INR',
      tripDuration: 'week',
      accommodation: 'homestay',
      completeOnboarding: true,
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      onboardingCompleted: true,
      profile: { city: 'Pune', travelStyle: 'relaxed-explorer', interests: ['trekking', 'food', 'photography'] },
    });
    expect(res.body.data.profileCompletion).toBeGreaterThan(70);
    expect((await u.patch('/api/profiles/me', { interests: ['not-a-real-interest'] })).status).toBe(400);
    expect((await u.patch('/api/profiles/me', { budgetMinMinor: 500, budgetMaxMinor: 100 })).status).toBe(400);
    // Optional fields can be cleared again.
    const cleared = await u.patch('/api/profiles/me', { bio: '', accommodation: null });
    expect(cleared.body.data.profile).toMatchObject({ bio: '', accommodation: null });
  });

  it('applies privacy settings to the public profile and never exposes private fields', async () => {
    const u = await createUser({ name: 'Priya Sharma' });
    const viewer = await createUser();
    await u.patch('/api/profiles/me', { city: 'Jaipur', bio: 'Hello' });
    const open = await viewer.get(`/api/users/${u.id}`);
    expect(open.body.data).toMatchObject({ name: 'Priya Sharma', city: 'Jaipur' });
    expect(open.body.data.age).toBeGreaterThanOrEqual(18);
    expect(JSON.stringify(open.body.data)).not.toMatch(/example\.com|dateOfBirth|1996/);

    await u.patch('/api/profiles/me/settings', { privacy: { showAge: false, showCity: false } });
    const hidden = (await viewer.get(`/api/users/${u.id}`)).body.data;
    expect(hidden.age).toBeUndefined();
    expect(hidden.city).toBeUndefined();

    await u.patch('/api/profiles/me/settings', { privacy: { profileVisibility: 'MATCHES_ONLY' } });
    const limited = (await viewer.get(`/api/users/${u.id}`)).body.data;
    expect(limited).toMatchObject({ name: 'Priya', limited: true });
    expect(limited.bio).toBeUndefined();
  });

  it('validates avatar uploads by content, not by file name', async () => {
    const u = await createUser();
    const fake = await u.agent
      .post('/api/profiles/me/avatar')
      .set('x-csrf-token', u.csrf)
      .attach('avatar', Buffer.from('<script>alert(1)</script>'), { filename: 'photo.png', contentType: 'image/png' });
    expect(fake.status).toBe(400);
    expect(fake.body.code).toBe('UPLOAD_INVALID');
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    );
    const real = await u.agent
      .post('/api/profiles/me/avatar')
      .set('x-csrf-token', u.csrf)
      .attach('avatar', png, { filename: 'me.png', contentType: 'image/png' });
    expect(real.status).toBe(200);
    expect(real.body.data.avatarUrl).toMatch(/^\/uploads\/avatars\/[\w-]+\.png$/);
    expect((await u.delete('/api/profiles/me/avatar')).body.data.avatarUrl).toBeNull();
  });

  it('account deletion needs the password, deactivates immediately and blocks sign-in', async () => {
    const u = await createUser();
    expect((await u.post('/api/auth/delete-account', { password: 'Wrong@12345' })).status).toBe(400);
    expect((await u.post('/api/auth/delete-account', { password: PASSWORD, reason: 'Testing' })).status).toBe(200);
    expect((await u.get('/api/auth/me')).status).toBe(401);
    const login = await (await anonymous()).post('/api/auth/login', { email: u.email, password: PASSWORD });
    expect(login.status).toBe(403);
    expect(login.body.code).toBe('ACCOUNT_DELETED');
    expect((await User.findById(u.id))!.status).toBe('PENDING_DELETION');
  });
});

describe('error handling', () => {
  it('returns the standard envelope for unknown routes and malformed JSON, without stack traces', async () => {
    const c = await anonymous();
    const missing = await c.get('/api/does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ success: false, message: expect.any(String), code: 'ROUTE_NOT_FOUND' });
    const bad = await c.agent
      .post('/api/auth/login')
      .set('x-csrf-token', c.csrf)
      .set('Content-Type', 'application/json')
      .send('{"email": ');
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('INVALID_JSON');
    expect(JSON.stringify(bad.body)).not.toMatch(/at .*\.(ts|js):\d+/);
  });
  it('exposes health and generated OpenAPI docs', async () => {
    const c = await anonymous();
    const health = await c.get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.data.database).toBe('connected');
    const spec = await c.get('/api/openapi.json');
    expect(spec.body.openapi).toBe('3.1.0');
    expect(Object.keys(spec.body.paths).length).toBeGreaterThan(60);
    expect(
      spec.body.paths['/auth/register'].post.requestBody.content['application/json'].schema.properties,
    ).toHaveProperty('email');
  });
});
