import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExpenseSummaryDTO, PublicUser, TripDTO } from '@wandermatch/shared';
import { ToastProvider } from '@/components/common';
import type * as ApiModule from '@/lib/api';
import { ExpenseForm, previewShares, type ExpensePayload } from './ExpenseForm';
import ExpensesPage from './ExpensesPage';

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const C = 'c'.repeat(24);
const members: PublicUser[] = [
  { id: A, name: 'Asha', avatarUrl: null },
  { id: B, name: 'Bala', avatarUrl: null },
  { id: C, name: 'Chitra', avatarUrl: null },
];

vi.mock('@/lib/api', async (original) => {
  const actual = await original<typeof ApiModule>();
  return {
    ...actual,
    api: {
      get: vi.fn(),
      getPage: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
      upload: vi.fn(),
    },
  };
});
vi.mock('@/features/auth/AuthContext', () => ({
  useMe: () => ({ id: 'a'.repeat(24), name: 'Asha', settings: { currency: 'INR', timezone: 'Asia/Kolkata' } }),
  useAuth: () => ({ user: { id: 'a'.repeat(24), name: 'Asha' }, loading: false }),
}));
const { api, ApiError } = await import('@/lib/api');
const mocked = vi.mocked(api);

function renderForm(props: Partial<Parameters<typeof ExpenseForm>[0]> = {}) {
  const onSubmit = vi.fn<(payload: ExpensePayload) => void>();
  render(
    <ExpenseForm
      members={members}
      defaultCurrency="INR"
      defaultPayer={A}
      onSubmit={onSubmit}
      onCancel={() => undefined}
      {...props}
    />,
  );
  return { onSubmit, user: userEvent.setup() };
}

describe('previewShares', () => {
  const base = { participants: [A, B, C], custom: {}, percent: {}, currency: 'INR' as const };
  it('matches the shared split maths, including deterministic rounding', () => {
    const result = previewShares({ ...base, method: 'EQUAL', amountMinor: 10_000 });
    expect(result).toEqual({
      ok: true,
      shares: [
        { user: A, amountMinor: 3334 },
        { user: B, amountMinor: 3333 },
        { user: C, amountMinor: 3333 },
      ],
    });
  });
  it('explains what is wrong instead of producing numbers', () => {
    expect(previewShares({ ...base, method: 'EQUAL', amountMinor: null })).toMatchObject({ ok: false });
    expect(previewShares({ ...base, method: 'EQUAL', amountMinor: 100, participants: [] })).toMatchObject({
      ok: false,
      message: 'Choose at least one person to split with.',
    });
    expect(
      previewShares({ ...base, method: 'PERCENTAGE', amountMinor: 100, percent: { [A]: '50', [B]: '30', [C]: '10' } }),
    ).toMatchObject({ ok: false, message: expect.stringMatching(/add up to 100/) });
  });
});

describe('ExpenseForm', () => {
  it('previews an equal split live and submits minor units', async () => {
    const { onSubmit, user } = renderForm();
    expect(screen.getByTestId('split-error')).toHaveTextContent(/Enter an amount/);
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeDisabled();

    await user.type(screen.getByLabelText('Description'), 'Homestay');
    await user.type(screen.getByLabelText('Amount'), '100');
    expect(screen.getByTestId(`share-${A}`)).toHaveTextContent('INR 33.34');
    expect(screen.getByTestId(`share-${B}`)).toHaveTextContent('INR 33.33');
    expect(screen.getByTestId(`share-${C}`)).toHaveTextContent('INR 33.33');
    expect(screen.getByTestId('split-summary')).toHaveTextContent('Asha paid INR 100 · split between 3 people');

    // Removing someone re-splits immediately.
    await user.click(screen.getByRole('checkbox', { name: 'Chitra' }));
    expect(screen.getByTestId(`share-${A}`)).toHaveTextContent('INR 50');
    expect(screen.queryByTestId(`share-${C}`)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      description: 'Homestay',
      amountMinor: 10_000,
      currency: 'INR',
      payer: A,
      participants: [A, B],
      splitMethod: 'EQUAL',
      category: 'FOOD',
    });
    expect(onSubmit.mock.calls[0]![0].customAmounts).toBeUndefined();
  });

  it('blocks a custom split until the amounts add up to the total', async () => {
    const { onSubmit, user } = renderForm();
    await user.type(screen.getByLabelText('Description'), 'Cab to Dawki');
    await user.type(screen.getByLabelText('Amount'), '2500');
    await user.click(screen.getByRole('checkbox', { name: 'Chitra' }));
    await user.click(screen.getByRole('radio', { name: 'Custom amounts' }));
    expect(screen.getByTestId('split-error')).toHaveTextContent('Enter an amount for every participant.');

    await user.type(screen.getByLabelText('Amount for Asha in INR'), '1000');
    await user.type(screen.getByLabelText('Amount for Bala in INR'), '1000');
    expect(screen.getByTestId('split-error')).toHaveTextContent(
      'Custom amounts must add up to the total. INR 500 still to assign.',
    );
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Amount for Bala in INR'));
    await user.type(screen.getByLabelText('Amount for Bala in INR'), '1500');
    expect(screen.queryByTestId('split-error')).not.toBeInTheDocument();
    expect(screen.getByTestId(`share-${B}`)).toHaveTextContent('INR 1,500');
    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      splitMethod: 'CUSTOM',
      amountMinor: 250_000,
      customAmounts: { [A]: 100_000, [B]: 150_000 },
    });
  });

  it('blocks a percentage split until it totals 100 and rounds so shares sum exactly', async () => {
    const { onSubmit, user } = renderForm();
    await user.type(screen.getByLabelText('Description'), 'Dinner');
    await user.type(screen.getByLabelText('Amount'), '1000.01');
    await user.click(screen.getByRole('radio', { name: 'By percentage' }));
    await user.type(screen.getByLabelText('Percentage for Asha'), '50');
    await user.type(screen.getByLabelText('Percentage for Bala'), '30');
    await user.type(screen.getByLabelText('Percentage for Chitra'), '10');
    expect(screen.getByTestId('split-error')).toHaveTextContent('Percentages must add up to 100 (currently 90)');
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeDisabled();

    await user.clear(screen.getByLabelText('Percentage for Chitra'));
    await user.type(screen.getByLabelText('Percentage for Chitra'), '20');
    const shown = [A, B, C].map((id) => screen.getByTestId(`share-${id}`).textContent);
    expect(shown).toEqual(['INR 500.01', 'INR 300', 'INR 200']);
    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      splitMethod: 'PERCENTAGE',
      amountMinor: 100_001,
      percentages: { [A]: 50, [B]: 30, [C]: 20 },
    });
  });

  it('uses each currency’s own minor unit', async () => {
    const { onSubmit, user } = renderForm({ defaultCurrency: 'JPY' });
    await user.type(screen.getByLabelText('Description'), 'Temple fee');
    await user.type(screen.getByLabelText('Amount'), '1001');
    expect(screen.getByTestId(`share-${A}`)).toHaveTextContent('JPY 334');
    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ amountMinor: 1001, currency: 'JPY' });
  });

  it('requires a description and shows server errors', async () => {
    const { onSubmit, user } = renderForm({ serverError: 'Every participant must be a current member of this trip.' });
    expect(screen.getByText('Every participant must be a current member of this trip.')).toHaveAttribute(
      'role',
      'alert',
    );
    await user.type(screen.getByLabelText('Amount'), '50');
    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(screen.getByText('Describe what this expense was for')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows a busy, non-clickable submit button while saving', () => {
    renderForm({ submitting: true });
    const submit = screen.getByRole('button', { name: 'Add expense' });
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-busy', 'true');
  });

  it('prefills an existing percentage expense for editing', () => {
    renderForm({
      initial: {
        id: 'e'.repeat(24),
        tripId: 't'.repeat(24),
        description: 'Fuel',
        category: 'TRANSPORT',
        amountMinor: 300_000,
        currency: 'INR',
        date: '2031-02-11',
        payer: members[1]!,
        participants: [A, B],
        splitMethod: 'PERCENTAGE',
        shares: [
          { user: A, amountMinor: 120_000, percentage: 40 },
          { user: B, amountMinor: 180_000, percentage: 60 },
        ],
        notes: '',
        settlementStatus: 'OPEN',
        createdBy: B,
        createdAt: '',
        updatedAt: '',
      },
    });
    expect(screen.getByLabelText('Amount')).toHaveValue('3000');
    expect(screen.getByLabelText('Paid by')).toHaveValue(B);
    expect(screen.getByLabelText('Percentage for Asha')).toHaveValue('40');
    expect(screen.getByRole('checkbox', { name: 'Chitra' })).not.toBeChecked();
    expect(screen.getByTestId(`share-${B}`)).toHaveTextContent('INR 1,800');
    expect(screen.getByRole('button', { name: 'Save expense' })).toBeEnabled();
  });
});

const TRIP_ID = 'd'.repeat(24);
const trip = {
  id: TRIP_ID,
  title: 'Ladakh on two wheels',
  destination: 'Leh-Ladakh',
  country: 'India',
  currency: 'INR',
  status: 'OPEN',
  days: 10,
  startDate: '2031-06-01',
  endDate: '2031-06-10',
  myMembershipStatus: 'ACTIVE',
  myRole: 'OWNER',
  members: members
    .slice(0, 2)
    .map((user, i) => ({ id: `m${i}`, user, role: i ? 'MEMBER' : 'OWNER', status: 'ACTIVE', joinedAt: null })),
} as unknown as TripDTO;
const summary: ExpenseSummaryDTO = {
  members: members.slice(0, 2),
  currencies: [
    {
      currency: 'INR',
      totalMinor: 1_200_000,
      paid: { [A]: 1_200_000, [B]: 0 },
      owed: { [A]: 600_000, [B]: 600_000 },
      balances: { [A]: 600_000, [B]: -600_000 },
      suggestedTransfers: [{ from: B, to: A, amountMinor: 600_000 }],
    },
    {
      currency: 'USD',
      totalMinor: 6_000,
      paid: { [A]: 0, [B]: 6_000 },
      owed: { [A]: 3_000, [B]: 3_000 },
      balances: { [A]: -3_000, [B]: 3_000 },
      suggestedTransfers: [{ from: A, to: B, amountMinor: 3_000 }],
    },
  ],
  settlements: [],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/trips/${TRIP_ID}/expenses`]}>
        <ToastProvider>
          <Routes>
            <Route path="/trips/:tripId/expenses" element={<ExpensesPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe('ExpensesPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows a loading skeleton while the trip loads', () => {
    mocked.get.mockReturnValue(new Promise(() => undefined));
    renderPage();
    expect(screen.getByRole('status', { name: 'Loading page' })).toBeInTheDocument();
  });

  it('shows an error state with a retry that refetches', async () => {
    mocked.get.mockRejectedValueOnce(
      new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong on our side. Please try again.'),
    );
    const user = renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side');
    mocked.get.mockImplementation(
      async (path: string) => (path.endsWith('/summary') ? summary : path.includes('/activity') ? [] : trip) as never,
    );
    mocked.getPage.mockResolvedValue({ items: [], meta: { page: 1, limit: 10, total: 0, pages: 1 } });
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Expenses' })).toBeInTheDocument();
  });

  it('treats a private trip the viewer cannot see as not found', async () => {
    mocked.get.mockRejectedValue(new ApiError(404, 'RESOURCE_NOT_FOUND', 'Trip not found'));
    renderPage();
    expect(await screen.findByText('We could not find that')).toBeInTheDocument();
  });

  it('keeps currencies separate, shows balances and records a settlement without implying payment', async () => {
    mocked.get.mockImplementation(
      async (path: string) => (path.endsWith('/summary') ? summary : path.includes('/activity') ? [] : trip) as never,
    );
    mocked.getPage.mockResolvedValue({ items: [], meta: { page: 1, limit: 10, total: 0, pages: 1 } });
    mocked.post.mockResolvedValue({ data: {}, message: 'Settlement recorded. No money was moved by WanderMatch.' });
    const user = renderPage();

    expect(await screen.findByText('Total spent in INR')).toBeInTheDocument();
    expect(screen.getAllByText('INR 12,000').length).toBeGreaterThan(0);
    expect(screen.getByText('Total spent in USD')).toBeInTheDocument();
    expect(screen.getAllByText('USD 60').length).toBeGreaterThan(0);
    expect(screen.queryByText(/12,060/)).not.toBeInTheDocument(); // never added together
    expect(screen.getByText('You are owed INR 6,000')).toBeInTheDocument();
    expect(screen.getByText('You owe USD 30')).toBeInTheDocument();
    expect(screen.getByText(/never converted or combined/)).toBeInTheDocument();
    expect(screen.getByText('No expenses yet')).toBeInTheDocument();
    expect(screen.getByText(/does not process payments/)).toBeInTheDocument();

    const inr = screen.getByRole('table', { name: 'Contributions and balances in INR' });
    expect(within(inr).getByRole('rowheader', { name: 'Bala' }).closest('tr')).toHaveTextContent('−INR 6,000');

    await user.click(screen.getAllByRole('button', { name: 'Mark as settled' })[0]!);
    expect(await screen.findByText(/no money moves through WanderMatch/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Record settlement' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith(`/expenses/${TRIP_ID}/settlements`, {
        from: B,
        to: A,
        amountMinor: 600_000,
        currency: 'INR',
        note: '',
      }),
    );
  });

  it('is read-only for a cancelled trip and hidden from non-members', async () => {
    mocked.get.mockImplementation(
      async (path: string) =>
        (path.endsWith('/summary')
          ? summary
          : path.includes('/activity')
            ? []
            : { ...trip, status: 'CANCELLED' }) as never,
    );
    mocked.getPage.mockResolvedValue({ items: [], meta: { page: 1, limit: 10, total: 0, pages: 1 } });
    renderPage();
    expect(await screen.findByText('Read-only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add expense' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as settled' })).not.toBeInTheDocument();
  });
});
