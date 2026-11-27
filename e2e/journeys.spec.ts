import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  API,
  ApiUser,
  PASSWORD,
  day,
  matchRequest,
  testApi,
  uiCreateDuoRequest,
  uiLogin,
  uniqueEmail,
  uniquePlace,
  verificationToken,
} from './helpers';

async function signedInPage(browser: Browser, user: ApiUser): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await uiLogin(page, user.email);
  return page;
}

test.describe('A. New user', () => {
  test('registers, verifies email, completes onboarding, reaches the dashboard and edits the profile', async ({
    page,
  }) => {
    const email = uniqueEmail('nina');
    await page.goto('/register');
    await page.getByLabel('Full name').fill('Nina Kapoor');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Date of birth').fill('1996-08-14');
    await page.getByRole('checkbox').check();
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/onboarding/);

    // Verify through the configured flow: the link "sent" to the development mailbox.
    const token = await verificationToken(email);
    await page.goto(`/verify-email/${token}`);
    await expect(page.getByText(/verified/i).first()).toBeVisible();

    await page.goto('/onboarding');
    await page.getByLabel('City').fill('Jaipur');
    await page.getByLabel('Country').fill('India');
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await page.getByRole('button', { name: 'Trekking', exact: true }).click();
    await page.getByRole('button', { name: 'Food', exact: true }).click();
    await page.getByRole('button', { name: 'Photography', exact: true }).click();
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await page.getByRole('button', { name: /skip for now/i }).click(); // optional step really is optional
    await page.getByRole('button', { name: 'Finish setup' }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Nina');
    await expect(page.getByText(/verify your email to unlock/i)).toHaveCount(0);

    await page.goto('/profile/edit');
    await page.getByLabel('Bio').fill('Slow traveller who never skips breakfast.');
    await page.getByRole('button', { name: /save/i }).first().click();
    await page.goto('/profile');
    await expect(page.getByText('Slow traveller who never skips breakfast.')).toBeVisible();
    await expect(page.getByText('Jaipur').first()).toBeVisible();
  });

  test('protected pages send guests to login and return them afterwards', async ({ page }) => {
    const user = await ApiUser.create('Gita Guest');
    await page.goto('/trips');
    await expect(page).toHaveURL(/\/login\?next=%2Ftrips/);
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/\/trips$/);
  });
});

test.describe('B. Solo / group trip', () => {
  test('creates, views and edits a trip, then adds itinerary activities and expenses', async ({ page }) => {
    const user = await ApiUser.create('Tara Planner');
    await uiLogin(page, user.email);

    await page.goto('/trips/create');
    await page.getByLabel('Trip title').fill('Monsoon week in Meghalaya');
    await page.getByLabel('Destination').fill('Shillong');
    await page.getByLabel('Country').fill('India');
    await page.getByLabel('Start date').fill(day(40));
    await page.getByLabel('End date').fill(day(45));
    await page.getByLabel('Budget per person').fill('30000');
    await page.getByRole('button', { name: 'Create trip' }).click();
    await expect(page).toHaveURL(/\/trips\/[a-f0-9]{24}$/);
    const tripUrl = page.url();
    await expect(page.getByRole('heading', { name: 'Monsoon week in Meghalaya' })).toBeVisible();
    await expect(page.getByText(/INR\s?30,000/).first()).toBeVisible();

    await page.goto(`${tripUrl}/edit`);
    await page.getByLabel('Trip title').fill('Meghalaya in the rain');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('heading', { name: 'Meghalaya in the rain' })).toBeVisible();

    await page.goto(`${tripUrl}/itinerary`);
    await page
      .getByRole('button', { name: /add (the first )?activity/i })
      .first()
      .click();
    await page.getByLabel('Title').fill('Nohkalikai Falls viewpoint');
    await page.getByLabel('Location').fill('Cherrapunji');
    await page.getByRole('dialog').getByRole('button', { name: 'Add activity' }).click();
    await expect(page.getByText('Nohkalikai Falls viewpoint').first()).toBeVisible();

    await page.goto(`${tripUrl}/expenses`);
    await page
      .getByRole('button', { name: /add (the first )?expense/i })
      .first()
      .click();
    await page.getByLabel('Description').fill('Homestay deposit');
    await page.getByRole('textbox', { name: 'Amount' }).fill('4500');
    await page.getByRole('dialog').getByRole('button', { name: 'Add expense' }).click();
    await expect(page.getByText('Homestay deposit').first()).toBeVisible();
    await expect(page.getByText(/INR\s?4,500/).first()).toBeVisible();

    // Everything above really reached the database.
    const tripId = tripUrl.split('/').pop()!;
    expect((await user.json(`/api/itinerary/${tripId}`))[0].title).toBe('Nohkalikai Falls viewpoint');
    expect((await user.json(`/api/expenses/${tripId}/summary`)).currencies[0].totalMinor).toBe(450_000);
  });
});

test.describe('C. Unknown Duo', () => {
  test('two strangers match, chat stays locked after one acceptance, unlocks after both, and messages persist', async ({
    browser,
  }) => {
    const place = uniquePlace();
    const a = await ApiUser.create('Aarav Mehta');
    const b = await ApiUser.create('Meera Iyer');
    const pageA = await signedInPage(browser, a);
    const pageB = await signedInPage(browser, b);

    // 1–2. Both create compatible requests through the real form.
    await uiCreateDuoRequest(pageA, place, day(60), day(67));
    await expect(pageA).toHaveURL(/\/unknown-duo$/); // nobody compatible yet
    await uiCreateDuoRequest(pageB, place, day(62), day(68));
    // 3–4. The engine found a candidate: B lands on the proposal and A has one too.
    await expect(pageB).toHaveURL(/\/matches\/[a-f0-9]{24}$/);
    const matchId = pageB.url().split('/').pop()!;
    await expect(pageB.getByText('Same destination').first()).toBeVisible();
    await expect(pageB.getByText(/Dates overlap by 6 days/).first()).toBeVisible();
    await expect(pageB.getByText('Aarav').first()).toBeVisible();
    await expect(pageB.getByText('Aarav Mehta')).toHaveCount(0); // surname hidden before mutual consent
    expect((await a.json('/api/notifications')).some((n: { type: string }) => n.type === 'MATCH_PROPOSAL')).toBe(true);

    // 5. A accepts — chat remains locked for both.
    await pageA.goto(`/matches/${matchId}`);
    await pageA.getByRole('button', { name: /^accept/i }).click();
    await expect(pageA.getByText(/waiting for/i).first()).toBeVisible();
    await expect(pageA.getByRole('link', { name: /open chat/i })).toHaveCount(0);
    expect((await a.get(`/api/chat/${matchId}/messages`)).status()).toBe(403);
    expect((await b.post(`/api/chat/${matchId}/messages`, { content: 'too early' })).status()).toBe(403);
    await pageA.goto(`/chat/${matchId}`);
    await expect(pageA.getByPlaceholder('Write a message…')).toHaveCount(0);

    // 6–7. B accepts — mutual match, chat unlocks.
    await pageB.reload();
    await pageB.getByRole('button', { name: /^accept/i }).click();
    await expect(pageB.getByRole('link', { name: /open chat/i }).first()).toBeVisible();
    expect((await b.json(`/api/matches/${matchId}`)).status).toBe('MUTUALLY_ACCEPTED');
    await expect(pageB.getByText('Aarav Mehta').first()).toBeVisible();

    // 8. Both exchange messages in real time.
    await pageB.goto(`/chat/${matchId}`);
    await pageA.goto(`/chat/${matchId}`);
    await expect(pageA.getByPlaceholder('Write a message…')).toBeVisible();
    await pageA.getByPlaceholder('Write a message…').fill('Hi Meera! Shall we meet at the café by the bus stand?');
    await pageA.getByRole('button', { name: 'Send message' }).click();
    await expect(
      pageB.getByLabel('Messages').getByText('Hi Meera! Shall we meet at the café by the bus stand?'),
    ).toBeVisible();
    await pageB.getByPlaceholder('Write a message…').fill('Yes — public place, perfect. See you there.');
    await pageB.getByPlaceholder('Write a message…').press('Enter');
    await expect(pageA.getByLabel('Messages').getByText('Yes — public place, perfect. See you there.')).toBeVisible();

    // Persistence: a full reload still shows the conversation, in order.
    await pageA.reload();
    await expect(
      pageA.getByLabel('Messages').getByText('Hi Meera! Shall we meet at the café by the bus stand?'),
    ).toBeVisible();
    await expect(pageA.getByLabel('Messages').getByText('Yes — public place, perfect. See you there.')).toBeVisible();
    const history = await b.json(`/api/chat/${matchId}/messages`);
    expect(history.messages.map((m: { senderId: string }) => m.senderId)).toEqual([a.id, b.id]);
    await pageA.context().close();
    await pageB.context().close();
  });
});

test.describe('D. Rejection and expiry', () => {
  async function pair() {
    const place = uniquePlace();
    const a = await ApiUser.create('Ravi Rao');
    const b = await ApiUser.create('Sana Shah');
    await a.post('/api/matching/requests', matchRequest(place));
    const matchId: string = (await (await b.post('/api/matching/requests', matchRequest(place))).json()).data.match.id;
    return { a, b, matchId };
  }

  test('a rejected proposal is closed for both people and cannot be accepted', async ({ browser }) => {
    const { a, b, matchId } = await pair();
    const pageA = await signedInPage(browser, a);
    await pageA.goto(`/matches/${matchId}`);
    await pageA.getByRole('button', { name: /^decline/i }).click();
    await pageA
      .getByRole('dialog')
      .getByRole('button', { name: /decline/i })
      .click();
    await expect(pageA.getByRole('button', { name: /^accept/i })).toHaveCount(0);
    await expect(pageA.getByText(/declined/i).first()).toBeVisible();

    // No longer active for the other traveller either.
    const pageB = await signedInPage(browser, b);
    await pageB.goto(`/matches/${matchId}`);
    await expect(pageB.getByRole('button', { name: /^accept/i })).toHaveCount(0);
    expect((await b.json('/api/matches?scope=active')).length).toBe(0);
    const late = await b.post(`/api/matches/${matchId}/decision`, { decision: 'ACCEPT' });
    expect(late.status()).toBe(409);
    expect((await late.json()).code).toBe('MATCH_CLOSED');
    await pageA.context().close();
    await pageB.context().close();
  });

  test('an expired proposal cannot be accepted', async ({ browser }) => {
    const { a, b, matchId } = await pair();
    expect((await testApi(`expire-match/${matchId}`)).status).toBe(200);

    // Even before the scheduler runs, accepting is refused…
    const res = await a.post(`/api/matches/${matchId}/decision`, { decision: 'ACCEPT' });
    expect(res.status()).toBe(409);
    expect((await res.json()).code).toBe('MATCH_EXPIRED');
    // …and the sweep has nothing left to do for it.
    expect((await testApi('run-sweep')).body.data.expiredMatches).toBe(0);
    expect((await b.json(`/api/matches/${matchId}`)).status).toBe('EXPIRED');

    const pageB = await signedInPage(browser, b);
    await pageB.goto(`/matches/${matchId}`);
    await expect(pageB.getByText(/expired/i).first()).toBeVisible();
    await expect(pageB.getByRole('button', { name: /^accept/i })).toHaveCount(0);
    expect((await b.get(`/api/chat/${matchId}/messages`)).status()).toBe(403);
    await pageB.context().close();
  });
});

test('the API used by these tests is the isolated E2E instance', async () => {
  const guest = await ApiUser.guest();
  expect((await guest.get(`${API}/api/health`)).status()).toBe(200);
  expect((await guest.json('/api/trips/discover')).length).toBe(0); // no development or seed data here
});
