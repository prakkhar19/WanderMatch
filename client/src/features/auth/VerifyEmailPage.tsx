import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, MailX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { Button, ButtonLink, Spinner, useToast } from '@/components/common';
import { useTitle } from '@/hooks';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from './AuthContext';
import { DevMailboxNotice } from './AuthShell';

type State = { status: 'verifying' } | { status: 'success'; message: string } | { status: 'error'; message: string };

export default function VerifyEmailPage() {
  useTitle('Verify your email');
  const { token = '' } = useParams();
  const { user, reload, emailDelivery } = useAuth();
  const toast = useToast();
  const [state, setState] = useState<State>({ status: 'verifying' });
  // Verification tokens are single-use: never post the same one twice (StrictMode runs effects twice in development).
  const attempted = useRef<string | null>(null);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  useEffect(() => {
    if (attempted.current === token) return;
    attempted.current = token;
    api
      .post('/auth/verify-email', { token })
      .then(async (res) => {
        await reloadRef.current();
        setState({ status: 'success', message: res.message });
      })
      .catch((err: unknown) => setState({ status: 'error', message: errorMessage(err) }));
  }, [token]);

  const resend = useMutation({
    mutationFn: () => api.post('/auth/resend-verification'),
    onSuccess: (r) => toast.success(r.message),
    onError: (e) => toast.error(e),
  });
  const alreadyVerified = state.status === 'error' && Boolean(user?.emailVerified);

  return (
    <div className="container-page flex min-h-[60vh] flex-col items-center justify-center py-16 text-center">
      {state.status === 'verifying' && (
        <>
          <Spinner className="size-10" label="Verifying your email" />
          <h1 className="mt-6 font-display text-3xl font-bold">Verifying your email…</h1>
        </>
      )}

      {(state.status === 'success' || alreadyVerified) && (
        <div role="status" className="flex flex-col items-center">
          <span className="inline-flex size-20 items-center justify-center rounded-3xl bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white">
            <CheckCircle2 className="size-10" aria-hidden />
          </span>
          <h1 className="mt-6 font-display text-4xl font-bold">
            {alreadyVerified ? 'Your email is already verified' : 'Email verified'}
          </h1>
          <p className="mt-3 max-w-md text-ink-600">
            {state.status === 'success' ? state.message : 'Unknown Duo and chat are unlocked on your account.'}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {user ? (
              <ButtonLink to={user.onboardingCompleted ? '/dashboard' : '/onboarding'}>
                {user.onboardingCompleted ? 'Go to dashboard' : 'Finish setting up your profile'}
              </ButtonLink>
            ) : (
              <ButtonLink to="/login">Log in to continue</ButtonLink>
            )}
            {user?.onboardingCompleted && (
              <ButtonLink to="/unknown-duo" variant="outline">
                Try Unknown Duo
              </ButtonLink>
            )}
          </div>
        </div>
      )}

      {state.status === 'error' && !alreadyVerified && (
        <div role="alert" className="flex w-full max-w-md flex-col items-center">
          <span className="inline-flex size-20 items-center justify-center rounded-3xl bg-coral-50 text-coral-700">
            <MailX className="size-10" aria-hidden />
          </span>
          <h1 className="mt-6 font-display text-4xl font-bold">We could not verify that link</h1>
          <p className="mt-3 text-ink-600">{state.message}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {user ? (
              <Button loading={resend.isPending} onClick={() => resend.mutate()}>
                Send a new link
              </Button>
            ) : (
              <ButtonLink to="/login">Log in to request a new link</ButtonLink>
            )}
            <ButtonLink to="/" variant="outline">
              Back to home
            </ButtonLink>
          </div>
          {user && resend.isSuccess && emailDelivery === 'dev-outbox' && (
            <div className="mt-6 w-full text-left">
              <DevMailboxNotice what="your new verification link" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
