import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Client errors (not found, forbidden, validation) will not fix themselves — only retry transient failures.
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
    },
    mutations: { retry: false },
  },
});

/** Query keys in one place so invalidation stays consistent across features. */
export const qk = {
  me: ['me'] as const,
  dashboard: ['dashboard'] as const,
  destinations: (params?: unknown) => ['destinations', params ?? {}] as const,
  destination: (id: string) => ['destination', id] as const,
  countries: ['countries'] as const,
  discover: (params?: unknown) => ['discover', params ?? {}] as const,
  trips: (params?: unknown) => ['trips', params ?? {}] as const,
  trip: (id: string) => ['trip', id] as const,
  tripActivity: (id: string, area?: string) => ['trip-activity', id, area ?? 'ALL'] as const,
  invitations: ['invitations'] as const,
  savedTrips: ['saved', 'trips'] as const,
  savedDestinations: ['saved', 'destinations'] as const,
  itinerary: (tripId: string) => ['itinerary', tripId] as const,
  expenses: (tripId: string, page = 1) => ['expenses', tripId, page] as const,
  expenseSummary: (tripId: string) => ['expense-summary', tripId] as const,
  requests: ['requests'] as const,
  candidates: (requestId: string) => ['candidates', requestId] as const,
  matches: (scope?: string, page = 1) => ['matches', scope ?? 'all', page] as const,
  match: (id: string) => ['match', id] as const,
  conversations: ['conversations'] as const,
  messages: (matchId: string) => ['messages', matchId] as const,
  notifications: (params?: unknown) => ['notifications', params ?? {}] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  profile: (userId: string) => ['profile', userId] as const,
  blocked: ['blocked'] as const,
  admin: (section: string, params?: unknown) => ['admin', section, params ?? {}] as const,
};
