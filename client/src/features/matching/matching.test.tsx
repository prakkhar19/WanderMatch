import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Compatibility, MatchDTO, Me } from '@wandermatch/shared';
import { ToastProvider } from '@/components/common';

const { apiMock, ApiErrorMock } = vi.hoisted(() => {
  class ApiErrorMock extends Error {
    constructor(
      public status: number,
      public code: string,
      message: string,
      public errors: { path: string; message: string }[] = [],
    ) {
      super(message);
    }
  }
  return {
    apiMock: {
      get: vi.fn(),
      getPage: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
      upload: vi.fn(),
    },
    ApiErrorMock,
  };
});
vi.mock('@/lib/api', () => ({
  api: apiMock,
  ApiError: ApiErrorMock,
  API_ORIGIN: '',
  assetUrl: (p: string | null | undefined) => p ?? undefined,
  errorMessage: (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.'),
  onSessionExpired: () => () => undefined,
  refreshSession: async () => true,
}));

const me = {
  id: 'u1',
  name: 'Aarav Mehta',
  email: 'aarav@example.com',
  emailVerified: true,
  role: 'USER',
  settings: { currency: 'INR', timezone: 'Asia/Kolkata' },
} as unknown as Me;
let currentUser: Me = me;
vi.mock('@/features/auth/AuthContext', () => ({
  useMe: () => currentUser,
  useAuth: () => ({ user: currentUser, loading: false, emailDelivery: 'dev-outbox' }),
}));

import { CompatibilityBreakdown } from './CompatibilityBreakdown';
import { MatchCard } from './MatchCard';
import MatchesPage from './MatchesPage';

const compatibility: Compatibility = {
  score: 82,
  overlapDays: 6,
  sharedInterests: ['trekking', 'food'],
  explanations: ['Same destination', 'Dates overlap by 6 days', '2 shared interests: Food, Trekking'],
  breakdown: {
    destination: { score: 1, weight: 0.3, available: true },
    dates: { score: 0.75, weight: 0.25, available: true },
    interests: { score: 0.4, weight: 0.25, available: true },
    budget: { score: 0.9, weight: 0.15, available: true },
    travelStyle: { score: 1, weight: 0.05, available: true },
  },
};
const request = {
  destination: 'Manali',
  country: 'India',
  startDate: '2030-01-10',
  endDate: '2030-01-17',
  budgetMinMinor: 2_000_000,
  budgetMaxMinor: 4_000_000,
  currency: 'INR',
  interests: ['trekking', 'food'],
  travelStyle: 'adventure-seeker',
  accommodation: 'hostel',
  note: '',
};

function match(overrides: Partial<MatchDTO> = {}): MatchDTO {
  return {
    id: 'm1',
    status: 'PENDING_ACCEPTANCE',
    myDecision: 'PENDING',
    partnerDecision: 'PENDING',
    partnerHasDecided: false,
    partner: { id: 'u2', name: 'Meera', avatarUrl: null },
    myRequest: {
      ...request,
      id: 'r1',
      tripId: 't1',
      days: 8,
      minOverlapDays: 2,
      discoverable: true,
      status: 'PROPOSED',
      expiresAt: '2030-01-01T00:00:00.000Z',
      createdAt: '2029-12-01T00:00:00.000Z',
      activeMatchId: 'm1',
    },
    partnerRequest: { ...request, requestId: 'r2' },
    compatibility,
    chatUnlocked: false,
    sharedTripId: null,
    expiresAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    closedReason: null,
    history: [],
    ...overrides,
  } as MatchDTO;
}

function wrap(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ToastProvider>{ui}</ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  currentUser = me;
});

describe('MatchCard decisions', () => {
  it('sends ACCEPT for this match and shows the server confirmation', async () => {
    apiMock.post.mockResolvedValue({
      data: match({ status: 'PARTIALLY_ACCEPTED', myDecision: 'ACCEPTED' }),
      message: 'You accepted. Chat unlocks if the other traveller accepts too.',
    });
    wrap(<MatchCard match={match()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Accept match' }));
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/matches/m1/decision', { decision: 'ACCEPT' }));
    expect(apiMock.post).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Chat unlocks if the other traveller accepts too/)).toBeInTheDocument();
  });

  it('asks for confirmation before sending REJECT', async () => {
    apiMock.post.mockResolvedValue({
      data: match({ status: 'REJECTED', myDecision: 'REJECTED' }),
      message: 'Proposal declined. We will keep looking.',
    });
    wrap(<MatchCard match={match()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(apiMock.post).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/cannot be reopened/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Decline match' }));
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/matches/m1/decision', { decision: 'REJECT' }));
  });

  it('surfaces a server refusal (e.g. the proposal expired) instead of pretending it worked', async () => {
    apiMock.post.mockRejectedValue(
      new ApiErrorMock(409, 'MATCH_EXPIRED', 'This proposal has expired and can no longer be answered.'),
    );
    wrap(<MatchCard match={match()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Accept match' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This proposal has expired');
  });

  it('never offers chat while the match is not mutual', () => {
    wrap(<MatchCard match={match()} />);
    expect(screen.queryByRole('link', { name: /open chat/i })).not.toBeInTheDocument();
    expect(screen.getByText('Chat unlocks only after you both accept')).toBeInTheDocument();
  });

  it('shows a waiting state — and still no chat — after only the viewer has accepted', () => {
    wrap(<MatchCard match={match({ status: 'PARTIALLY_ACCEPTED', myDecision: 'ACCEPTED' })} />);
    expect(screen.getByTestId('waiting')).toHaveTextContent(/waiting for the other traveller/i);
    expect(screen.queryByRole('button', { name: 'Accept match' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /open chat/i })).not.toBeInTheDocument();
  });

  it('tells the viewer when the partner has already accepted and keeps the decision open', () => {
    wrap(
      <MatchCard
        match={match({ status: 'PARTIALLY_ACCEPTED', partnerDecision: 'ACCEPTED', partnerHasDecided: true })}
      />,
    );
    expect(screen.getByText(/They said yes/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept match' })).toBeEnabled();
  });

  it('links to chat only once the match is mutual', () => {
    wrap(
      <MatchCard
        match={match({
          status: 'MUTUALLY_ACCEPTED',
          myDecision: 'ACCEPTED',
          partnerDecision: 'ACCEPTED',
          chatUnlocked: true,
          unreadCount: 3,
        })}
      />,
    );
    expect(screen.getByRole('link', { name: /open chat \(3\)/i })).toHaveAttribute('href', '/chat/m1');
    expect(screen.queryByRole('button', { name: 'Accept match' })).not.toBeInTheDocument();
  });

  it.each(['REJECTED', 'EXPIRED', 'CANCELLED'] as const)('offers no decision or chat on a %s proposal', (status) => {
    wrap(<MatchCard match={match({ status })} />);
    expect(screen.queryByRole('button', { name: 'Accept match' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /open chat/i })).not.toBeInTheDocument();
    expect(screen.getByText(/^Closed/)).toBeInTheDocument();
  });

  it('hides decision buttons once the deadline has passed, even if the status is still open', () => {
    wrap(<MatchCard match={match({ expiresAt: new Date(Date.now() - 60_000).toISOString() })} />);
    expect(screen.queryByRole('button', { name: 'Accept match' })).not.toBeInTheDocument();
  });

  it('shows the partner preview, score and reasons', () => {
    wrap(<MatchCard match={match()} />);
    expect(screen.getByRole('link', { name: 'Meera' })).toHaveAttribute('href', '/matches/m1');
    expect(screen.getByRole('img', { name: '82% compatible' })).toBeInTheDocument();
    expect(screen.getByText('Same destination')).toBeInTheDocument();
  });
});

describe('CompatibilityBreakdown', () => {
  it('renders every factor with its weight and score, plus the explanations', () => {
    render(<CompatibilityBreakdown compatibility={compatibility} />);
    expect(screen.getByText('· 30% of score')).toBeInTheDocument();
    expect(screen.getAllByText('· 25% of score')).toHaveLength(2);
    expect(screen.getByText('· 15% of score')).toBeInTheDocument();
    expect(screen.getByText('· 5% of score')).toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
    const reasons = screen.getByRole('list', { name: 'Why you match' });
    expect(within(reasons).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByText('Not comparable')).not.toBeInTheDocument();
  });

  it('marks an unavailable budget factor as not comparable rather than showing a score', () => {
    render(
      <CompatibilityBreakdown
        compatibility={{
          ...compatibility,
          breakdown: { ...compatibility.breakdown, budget: { score: null, weight: 0.15, available: false } },
        }}
      />,
    );
    expect(screen.getByText('Not comparable')).toBeInTheDocument();
    expect(screen.getByText(/Budgets could not be compared/)).toBeInTheDocument();
    expect(screen.queryByText('90%')).not.toBeInTheDocument();
  });
});

describe('MatchesPage states', () => {
  it('shows a loading skeleton, then the matches', async () => {
    let resolve!: (v: unknown) => void;
    apiMock.getPage.mockReturnValue(new Promise((r) => (resolve = r)));
    wrap(<MatchesPage />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    resolve({ items: [match()], meta: { page: 1, limit: 10, total: 1, pages: 1 } });
    expect(await screen.findByRole('link', { name: 'Meera' })).toBeInTheDocument();
    expect(apiMock.getPage).toHaveBeenCalledWith('/matches', { scope: 'active', page: 1, limit: 10 });
  });

  it('shows an error with a working retry', async () => {
    apiMock.getPage.mockRejectedValueOnce(
      new ApiErrorMock(500, 'INTERNAL_ERROR', 'Something went wrong on our side. Please try again.'),
    );
    apiMock.getPage.mockResolvedValueOnce({ items: [], meta: { page: 1, limit: 10, total: 0, pages: 1 } });
    wrap(<MatchesPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No active matches yet')).toBeInTheDocument();
  });

  it('switches to history and requests that scope', async () => {
    apiMock.getPage.mockResolvedValue({ items: [], meta: { page: 1, limit: 10, total: 0, pages: 1 } });
    wrap(<MatchesPage />);
    await screen.findByText('No active matches yet');
    await userEvent.click(screen.getByRole('tab', { name: 'History' }));
    expect(await screen.findByText('No past matches')).toBeInTheDocument();
    expect(apiMock.getPage).toHaveBeenLastCalledWith('/matches', { scope: 'history', page: 1, limit: 10 });
  });

  it('asks unverified users to verify their email instead of calling the API', () => {
    currentUser = { ...me, emailVerified: false };
    wrap(<MatchesPage />);
    expect(screen.getByText('Verify your email to use matches')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open development mailbox' })).toHaveAttribute('href', '/api/dev/outbox');
    expect(apiMock.getPage).not.toHaveBeenCalled();
  });
});
