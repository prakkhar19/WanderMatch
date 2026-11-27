import { expect, request, type APIRequestContext, type Page } from '@playwright/test';

export const API = 'http://localhost:5050';
export const PASSWORD = 'Travel@123';
let counter = 0;

export const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
export const uniqueEmail = (prefix = 'e2e') => `${prefix}.${Date.now().toString(36)}.${++counter}@example.com`;
export const uniquePlace = () => `Testville ${Date.now().toString(36)}${++counter}`;

/** A signed-in API client with its own cookie jar — used for setup and for API-level security checks. */
export class ApiUser {
  id = '';
  email = '';
  name = '';
  private csrf = '';
  constructor(public ctx: APIRequestContext) {}

  static async guest(): Promise<ApiUser> {
    const user = new ApiUser(await request.newContext({ baseURL: API }));
    await user.refreshCsrf();
    return user;
  }

  /** Registers, verifies the email through the real token flow, and completes onboarding. */
  static async create(name = 'Test Traveller', opts: { verify?: boolean } = {}): Promise<ApiUser> {
    const user = await ApiUser.guest();
    user.email = uniqueEmail(name.split(' ')[0]!.toLowerCase());
    user.name = name;
    const res = await user.post('/api/auth/register', {
      name,
      email: user.email,
      password: PASSWORD,
      dateOfBirth: '1995-05-05',
      acceptTerms: true,
    });
    expect(res.status(), await res.text()).toBe(201);
    user.id = (await res.json()).data.user.id;
    if (opts.verify !== false) {
      const token = await verificationToken(user.email);
      expect((await user.post('/api/auth/verify-email', { token })).status()).toBe(200);
    }
    await user.patch('/api/profiles/me', {
      city: 'Pune',
      country: 'India',
      interests: ['trekking', 'food', 'photography'],
      travelStyle: 'adventure-seeker',
      completeOnboarding: true,
    });
    return user;
  }

  async refreshCsrf() {
    this.csrf = (await (await this.ctx.get('/api/auth/csrf')).json()).data.csrfToken;
  }
  private headers() {
    return { 'x-csrf-token': this.csrf };
  }
  get(url: string) {
    return this.ctx.get(url);
  }
  post(url: string, data: unknown = {}) {
    return this.ctx.post(url, { data, headers: this.headers() });
  }
  put(url: string, data: unknown = {}) {
    return this.ctx.put(url, { data, headers: this.headers() });
  }
  patch(url: string, data: unknown = {}) {
    return this.ctx.patch(url, { data, headers: this.headers() });
  }
  delete(url: string) {
    return this.ctx.delete(url, { headers: this.headers() });
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async json<T = any>(url: string): Promise<T> {
    return (await (await this.get(url)).json()).data as T;
  }
}

/** Reads the verification link from the development mailbox (no SMTP is configured in tests). */
export async function verificationToken(email: string): Promise<string> {
  const ctx = await request.newContext({ baseURL: API });
  const mails = (await (await ctx.get('/api/test/outbox')).json()).data as { to: string; links: string[] }[];
  const link = mails.find((m) => m.to === email && m.links[0]?.includes('/verify-email/'))?.links[0];
  expect(link, `verification email for ${email}`).toBeTruthy();
  await ctx.dispose();
  return link!.split('/').pop()!;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function testApi(path: string, data: unknown = {}): Promise<{ status: number; body: any }> {
  const ctx = await request.newContext({ baseURL: API });
  const res = await ctx.post(`/api/test/${path}`, { data });
  const result = { status: res.status(), body: await res.json().catch(() => null) };
  await ctx.dispose();
  return result;
}

export function matchRequest(destination: string, overrides: Record<string, unknown> = {}) {
  return {
    destination,
    country: 'Testland',
    startDate: day(60),
    endDate: day(67),
    budgetMinMinor: 2_000_000,
    budgetMaxMinor: 4_000_000,
    currency: 'INR',
    interests: ['trekking', 'mountains', 'food'],
    travelStyle: 'adventure-seeker',
    accommodation: 'hostel',
    ...overrides,
  };
}

/** Signs in through the real login form. */
export async function uiLogin(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(/\/(dashboard|onboarding)/);
}

/** Fills and submits the real Unknown Duo request form. */
export async function uiCreateDuoRequest(page: Page, destination: string, start: string, end: string) {
  await page.goto('/unknown-duo/create');
  await page.getByLabel('Destination').fill(destination);
  await page.getByLabel('Country').fill('Testland');
  await page.getByLabel('Start date').fill(start);
  await page.getByLabel('End date').fill(end);
  await page.getByLabel('Minimum', { exact: true }).fill('20000');
  await page.getByLabel('Maximum', { exact: true }).fill('40000');
  await page.getByRole('button', { name: 'Find my travel partner' }).click();
}
