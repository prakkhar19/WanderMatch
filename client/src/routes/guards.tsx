import { ShieldAlert } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { EmptyState, Spinner } from '@/components/common';
import { AppLayout } from '@/components/layout/AppLayout';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { useAuth } from '@/features/auth/AuthContext';

export function FullPageSpinner() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner className="size-8" label="Loading WanderMatch" />
    </div>
  );
}

/**
 * Client-side guards exist for navigation and UX only. Every protected
 * resource is independently authorised by the API.
 */
export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return <Outlet />;
}

/** Sends people who have not finished onboarding to the wizard first. */
export function RequireOnboarded() {
  const { user } = useAuth();
  if (user && !user.onboardingCompleted) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

export function GuestOnly() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (user) return <Navigate to={user.onboardingCompleted ? '/dashboard' : '/onboarding'} replace />;
  return <Outlet />;
}

export function RequireAdmin() {
  const { user } = useAuth();
  if (user?.role !== 'ADMIN') {
    return (
      <EmptyState icon={ShieldAlert} title="Administrators only" description="You do not have access to this area." />
    );
  }
  return <Outlet />;
}

/** Pages that work signed-in or signed-out (Explore, destinations) use whichever shell fits. */
export function AdaptiveLayout() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  return user?.onboardingCompleted ? <AppLayout /> : <PublicLayout />;
}

/** Wraps public page content in a padded container when shown inside the public shell. */
export function AdaptiveContainer() {
  const { user } = useAuth();
  return user?.onboardingCompleted ? (
    <Outlet />
  ) : (
    <div className="container-page py-10">
      <Outlet />
    </div>
  );
}
