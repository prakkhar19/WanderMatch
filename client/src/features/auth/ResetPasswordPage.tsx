import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router';
import { z } from 'zod';
import { LIMITS, passwordField } from '@wandermatch/shared';
import { Button, ButtonLink, FormError, Notice } from '@/components/common';
import { useTitle } from '@/hooks';
import { ApiError, api, errorMessage } from '@/lib/api';
import { useAuth } from './AuthContext';
import { AuthShell, PasswordField } from './AuthShell';

const schema = z
  .object({ password: passwordField, confirm: z.string().min(1, 'Please confirm your new password') })
  .refine((v) => v.password === v.confirm, { message: 'The passwords do not match', path: ['confirm'] });

export default function ResetPasswordPage() {
  useTitle('Choose a new password');
  const { token = '' } = useParams();
  const { reload } = useAuth();
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { password: '', confirm: '' } });
  const { errors } = form.formState;
  const mutation = useMutation({
    mutationFn: (values: { password: string }) =>
      api.post('/auth/reset-password', { token, password: values.password }),
    // The server signs every device out after a reset, so drop any cached session here too.
    onSuccess: () => reload(),
  });
  const linkInvalid =
    mutation.error instanceof ApiError &&
    (mutation.error.code === 'TOKEN_INVALID' || mutation.error.errors.some((e) => e.path === 'token'));

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="For your security, every device will be signed out once your password changes."
    >
      {mutation.isSuccess ? (
        <div className="space-y-5" role="status">
          <Notice tone="success" icon={CheckCircle2} title="Password updated">
            {mutation.data.message}
          </Notice>
          <ButtonLink to="/login" size="lg">
            Log in
          </ButtonLink>
        </div>
      ) : (
        <form
          noValidate
          className="space-y-5"
          aria-label="Choose a new password"
          onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
        >
          <PasswordField
            label="New password"
            autoComplete="new-password"
            error={errors.password?.message}
            hint={`At least ${LIMITS.passwordMin} characters, with a letter and a number.`}
            {...form.register('password')}
          />
          <PasswordField
            label="Confirm new password"
            autoComplete="new-password"
            error={errors.confirm?.message}
            {...form.register('confirm')}
          />
          <FormError message={mutation.isError ? errorMessage(mutation.error) : null} />
          {linkInvalid && (
            <p className="text-sm">
              <Link to="/forgot-password" className="font-semibold text-brand-700 underline underline-offset-2">
                Request a new reset link
              </Link>
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" loading={mutation.isPending}>
            Update password
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
