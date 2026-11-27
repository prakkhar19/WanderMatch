import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { loginSchema } from '@wandermatch/shared';
import { Button, FormError } from '@/components/common';
import { TextField } from '@/components/forms';
import { useTitle } from '@/hooks';
import { errorMessage } from '@/lib/api';
import { useAuth } from './AuthContext';
import { AuthShell, PasswordField } from './AuthShell';

/** Only same-site paths are honoured, so ?next= cannot be used as an open redirect. */
export const safeNext = (next: string | null): string | null =>
  next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : null;

export default function LoginPage() {
  useTitle('Log in');
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const user = await login(values);
      navigate(user.onboardingCompleted ? (safeNext(params.get('next')) ?? '/dashboard') : '/onboarding', {
        replace: true,
      });
    } catch (err) {
      setFormError(errorMessage(err));
    }
  });

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to pick up your plans where you left them."
      footer={
        <>
          New to WanderMatch?{' '}
          <Link to="/register" className="font-semibold text-brand-700 underline underline-offset-2">
            Create an account
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={onSubmit} className="space-y-5" aria-label="Log in">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          error={errors.email?.message}
          {...form.register('email')}
        />
        <div>
          <PasswordField
            label="Password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...form.register('password')}
          />
          <p className="mt-2 text-right text-sm">
            <Link to="/forgot-password" className="font-semibold text-brand-700 underline underline-offset-2">
              Forgot your password?
            </Link>
          </p>
        </div>
        <FormError message={formError} />
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Log in
        </Button>
      </form>
    </AuthShell>
  );
}
