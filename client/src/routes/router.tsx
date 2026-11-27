import { type ComponentType } from 'react';
import { Navigate, Outlet, ScrollRestoration, createBrowserRouter, type RouteObject } from 'react-router';
import { ToastProvider } from '@/components/common';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { AppLayout } from '@/components/layout/AppLayout';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { SocketProvider } from '@/lib/socket';
import { NotFoundPage, RouteErrorBoundary } from './ErrorPages';
import {
  AdaptiveContainer,
  AdaptiveLayout,
  FullPageSpinner,
  GuestOnly,
  RequireAdmin,
  RequireAuth,
  RequireOnboarded,
} from './guards';

/** Every page is its own lazily-loaded chunk. */
const page = (path: string | undefined, load: () => Promise<{ default: ComponentType }>, index = false): RouteObject =>
  ({
    ...(index ? { index: true } : { path }),
    lazy: async () => ({ Component: (await load()).default }),
    HydrateFallback: FullPageSpinner,
  }) as RouteObject;

function Root() {
  return (
    <ToastProvider>
      <SocketProvider>
        <Outlet />
        <ScrollRestoration />
      </SocketProvider>
    </ToastProvider>
  );
}

export const routes: RouteObject[] = [
  {
    element: <Root />,
    errorElement: <RouteErrorBoundary />,
    children: [
      // ── Public marketing & legal ─────────────────────────────────────────
      {
        element: <PublicLayout />,
        children: [
          page('/', () => import('@/features/public/LandingPage')),
          page('/about', () => import('@/features/public/AboutPage')),
          page('/safety', () => import('@/features/public/SafetyPage')),
          page('/terms', () => import('@/features/public/TermsPage')),
          page('/privacy', () => import('@/features/public/PrivacyPage')),
          page('/contact', () => import('@/features/public/ContactPage')),
          page('/forgot-password', () => import('@/features/auth/ForgotPasswordPage')),
          page('/reset-password/:token', () => import('@/features/auth/ResetPasswordPage')),
          page('/verify-email/:token', () => import('@/features/auth/VerifyEmailPage')),
          {
            element: <GuestOnly />,
            children: [
              page('/login', () => import('@/features/auth/LoginPage')),
              page('/register', () => import('@/features/auth/RegisterPage')),
            ],
          },
        ],
      },
      // ── Public or signed-in (shell adapts) ───────────────────────────────
      {
        element: <AdaptiveLayout />,
        children: [
          {
            element: <AdaptiveContainer />,
            children: [
              page('/explore', () => import('@/features/explore/ExplorePage')),
              page('/destinations/:id', () => import('@/features/explore/DestinationPage')),
            ],
          },
        ],
      },
      // ── Authenticated ────────────────────────────────────────────────────
      {
        element: <RequireAuth />,
        children: [
          page('/onboarding', () => import('@/features/profile/OnboardingPage')),
          {
            element: <RequireOnboarded />,
            children: [
              {
                element: <AppLayout />,
                children: [
                  page('/dashboard', () => import('@/features/dashboard/DashboardPage')),
                  page('/profile', () => import('@/features/profile/ProfilePage')),
                  page('/profile/edit', () => import('@/features/profile/ProfileEditPage')),
                  page('/profile/:userId', () => import('@/features/profile/PublicProfilePage')),
                  page('/settings', () => import('@/features/profile/SettingsPage')),
                  page('/saved', () => import('@/features/explore/SavedPage')),
                  page('/trips', () => import('@/features/trips/TripsPage')),
                  page('/trips/create', () => import('@/features/trips/TripCreatePage')),
                  page('/trips/:tripId', () => import('@/features/trips/TripDetailPage')),
                  page('/trips/:tripId/edit', () => import('@/features/trips/TripEditPage')),
                  page('/trips/:tripId/itinerary', () => import('@/features/itinerary/ItineraryPage')),
                  page('/trips/:tripId/expenses', () => import('@/features/expenses/ExpensesPage')),
                  page('/unknown-duo', () => import('@/features/matching/UnknownDuoPage')),
                  page('/unknown-duo/create', () => import('@/features/matching/UnknownDuoCreatePage')),
                  page('/matches', () => import('@/features/matching/MatchesPage')),
                  page('/matches/:matchId', () => import('@/features/matching/MatchDetailPage')),
                  page('/chat', () => import('@/features/chat/ChatPage')),
                  page('/chat/:matchId', () => import('@/features/chat/ChatPage')),
                  page('/notifications', () => import('@/features/notifications/NotificationsPage')),
                  {
                    path: '/admin',
                    element: <RequireAdmin />,
                    children: [
                      {
                        element: <AdminLayout />,
                        children: [
                          page(undefined, () => import('@/features/admin/AdminOverviewPage'), true),
                          page('users', () => import('@/features/admin/AdminUsersPage')),
                          page('trips', () => import('@/features/admin/AdminTripsPage')),
                          page('matches', () => import('@/features/admin/AdminMatchesPage')),
                          page('reports', () => import('@/features/admin/AdminReportsPage')),
                          page('analytics', () => import('@/features/admin/AdminAnalyticsPage')),
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      { path: '/home', element: <Navigate to="/" replace /> },
      // Unknown URLs get a real 404 for everyone — guests are not bounced to the login page.
      { element: <PublicLayout />, children: [{ path: '*', element: <NotFoundPage /> }] },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
