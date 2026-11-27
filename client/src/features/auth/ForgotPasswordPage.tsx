import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { MailCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { forgotPasswordSchema } from '@wandermatch/shared';
import { Button, FormError, Notice } from '@/components/common';
import { TextField } from '@/components/forms';
import { useTitle } from '@/hooks';
import { api, errorMessage } from '@/lib/api';
import type { EmailDelivery } from './AuthContext';
import { AuthShell, DevMailboxNotice } from './AuthShell';

export default function ForgotPasswordPage() {
  useTitle('Forgot password');
  const form = useForm({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: '' } });
  const mutation = useMutation({
    mutationFn: (values: { email: string }) =>
      api.post<{ emailDelivery: EmailDelivery }>('/auth/forgot-password', values),
  });
  const delivery = mutation.data?.data.emailDelivery;

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter the email you signed up with and we will send a link to choose a new password."
      footer={
        <Link to="/login" className="font-semibold text-brand-700 underline underline-offset-2">
          Back to log in
        </Link>
      }
    >
      {mutation.isSuccess ? (
        <div className="space-y-4" role="status">
          <Notice tone="success" icon={MailCheck} title="Request received">
            {mutation.data.message} The link is valid for one hour.
          </Notice>
          {delivery === 'dev-outbox' && <DevMailboxNotice what="the reset link" />}
          {delivery === 'not-configured' && (
            <Notice tone="warning" title="Email delivery is not configured">
              This server cannot send email right now, so no reset link was sent. Please contact support.
            </Notice>
          )}
          <Button variant="outline" onClick={() => mutation.reset()}>
            Use a different email
          </Button>
        </div>
      ) : (
        <form
          noValidate
          className="space-y-5"
          aria-label="Request password reset"
          onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
        >
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            inputMode="email"
            error={form.formState.errors.email?.message}
            {...form.register('email')}
          />
          <FormError message={mutation.isError ? errorMessage(mutation.error) : null} />
          <Button type="submit" size="lg" className="w-full" loading={mutation.isPending}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
