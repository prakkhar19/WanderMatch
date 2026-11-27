import { Compass, RefreshCw } from 'lucide-react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { Button, ButtonLink } from '@/components/common';
import { Logo } from '@/components/layout/Logo';
import { useTitle } from '@/hooks';

export function NotFoundPage() {
  useTitle('Page not found');
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-6 py-20 text-center">
      <span className="mb-6 inline-flex size-20 items-center justify-center rounded-3xl bg-brand-50 text-brand-700">
        <Compass className="size-10" aria-hidden />
      </span>
      <p className="text-sm font-bold tracking-widest text-brand-700 uppercase">404</p>
      <h1 className="mt-2 font-display text-4xl font-semibold">This trail does not exist</h1>
      <p className="mt-3 max-w-md text-ink-600">
        The page you are looking for has moved, or the link is not quite right.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <ButtonLink to="/">Back to home</ButtonLink>
        <ButtonLink to="/explore" variant="outline">
          Explore destinations
        </ButtonLink>
      </div>
    </div>
  );
}

/** Route-level error boundary: a rendering or loading failure never leaves a blank screen. */
export function RouteErrorBoundary() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  if (import.meta.env.DEV) console.error(error);
  // A stale tab after a new deployment fails to load old chunks; a reload fixes it.
  const chunkError =
    error instanceof Error &&
    /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(error.message);
  return (
    <div role="alert" className="flex min-h-dvh flex-col items-center justify-center bg-sand-50 px-6 py-20 text-center">
      <Logo />
      <h1 className="mt-10 font-display text-3xl font-semibold">
        {chunkError ? 'WanderMatch has been updated' : 'Something went wrong'}
      </h1>
      <p className="mt-3 max-w-md text-ink-600">
        {chunkError
          ? 'Reload the page to get the latest version.'
          : 'An unexpected error interrupted this page. Your data is safe — reloading usually fixes it.'}
      </p>
      <div className="mt-8 flex gap-3">
        <Button onClick={() => window.location.reload()} leftIcon={<RefreshCw className="size-4" aria-hidden />}>
          Reload
        </Button>
        <ButtonLink to="/" variant="outline" reloadDocument>
          Go home
        </ButtonLink>
      </div>
    </div>
  );
}
