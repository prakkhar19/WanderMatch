import request from 'supertest';
import { addDays, toISODate } from '@wandermatch/shared';
import { createApp } from '../../src/app';
import { User } from '../../src/models';

export const app = createApp();
export const PASSWORD = 'Travel@123';
let counter = 0;

/** A browser-like client: keeps cookies and sends the CSRF header on every write. */
export class Client {
  agent = request.agent(app);
  csrf = '';
  id = '';
  email = '';
  cookie = '';
  csrfCookie = '';

  async init() {
    const res = await this.agent.get('/api/auth/csrf');
    this.csrf = res.body.data.csrfToken;
    this.csrfCookie = ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .map((c) => c.split(';')[0])
      .join('; ');
    return this;
  }
  get(url: string) {
    return this.agent.get(url);
  }
  post(url: string, body?: object) {
    return this.agent
      .post(url)
      .set('x-csrf-token', this.csrf)
      .send(body ?? {});
  }
  patch(url: string, body?: object) {
    return this.agent
      .patch(url)
      .set('x-csrf-token', this.csrf)
      .send(body ?? {});
  }
  put(url: string, body?: object) {
    return this.agent
      .put(url)
      .set('x-csrf-token', this.csrf)
      .send(body ?? {});
  }
  delete(url: string) {
    return this.agent.delete(url).set('x-csrf-token', this.csrf);
  }
}

export const anonymous = () => new Client().init();

export async function createUser(opts: { name?: string; verified?: boolean; admin?: boolean } = {}): Promise<Client> {
  const client = await new Client().init();
  counter += 1;
  client.email = `user${counter}_${Math.random().toString(36).slice(2, 7)}@example.com`;
  const res = await client.post('/api/auth/register', {
    name: opts.name ?? `Traveller ${counter}`,
    email: client.email,
    password: PASSWORD,
    dateOfBirth: '1996-04-12',
    acceptTerms: true,
  });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  client.id = res.body.data.user.id;
  const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  client.cookie = cookies.map((c) => c.split(';')[0]).join('; ');
  const set: Record<string, unknown> = {};
  if (opts.verified !== false) set.emailVerified = true;
  if (opts.admin) set.role = 'ADMIN';
  if (Object.keys(set).length) await User.updateOne({ _id: client.id }, { $set: set });
  return client;
}

/** ISO date `n` days from today — keeps fixtures in the future whenever the suite runs. */
export const day = (n: number) => toISODate(addDays(new Date(), n));

let place = 0;
/** A destination nobody else in this test file is using, so scenarios never cross-match. */
export const uniquePlace = () => ({
  destination: `Testville ${++place} ${Math.random().toString(36).slice(2, 6)}`,
  country: 'Testland',
});

export function requestBody(overrides: Record<string, unknown> = {}) {
  return {
    destination: 'Manali',
    country: 'India',
    startDate: day(60),
    endDate: day(67),
    budgetMinMinor: 2_000_000,
    budgetMaxMinor: 4_000_000,
    currency: 'INR',
    interests: ['trekking', 'mountains', 'food', 'photography'],
    travelStyle: 'adventure-seeker',
    accommodation: 'hostel',
    note: 'Looking for an easy-going trek buddy',
    ...overrides,
  };
}

export function tripBody(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Monsoon in Meghalaya',
    description: 'Waterfalls and root bridges',
    destination: 'Shillong',
    country: 'India',
    startDate: day(40),
    endDate: day(46),
    budgetMinor: 3_000_000,
    currency: 'INR',
    maxTravelers: 4,
    type: 'GROUP',
    visibility: 'PRIVATE',
    interests: ['nature', 'trekking'],
    ...overrides,
  };
}
