import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, LifeBuoy, Send, ShieldAlert } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { contactSchema } from '@wandermatch/shared';
import { Button, Card, FormError } from '@/components/common';
import { TextAreaField, TextField } from '@/components/forms';
import { useAuth } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { api, errorMessage } from '@/lib/api';

export default function ContactPage() {
  useTitle('Contact');
  const { user } = useAuth();
  const form = useForm({
    resolver: zodResolver(contactSchema),
    defaultValues: { name: user?.name ?? '', email: user?.email ?? '', subject: '', message: '' },
  });
  const { errors } = form.formState;
  const mutation = useMutation({ mutationFn: (values: unknown) => api.post('/reports/contact', values) });

  return (
    <div className="container-page grid gap-12 py-14 lg:grid-cols-[1fr_1.2fr] lg:py-20">
      <div>
        <p className="text-sm font-bold tracking-widest text-brand-700 uppercase">Contact</p>
        <h1 className="mt-3 font-display text-5xl font-bold">Talk to the team</h1>
        <p className="mt-5 text-lg leading-8 text-ink-600">
          Questions, feedback, partnership ideas or a problem with your account — write to us and a person will read it.
        </p>
        <ul className="mt-9 space-y-5">
          <li className="flex gap-4">
            <ShieldAlert className="mt-0.5 size-6 shrink-0 text-coral-600" aria-hidden />
            <div>
              <h2 className="font-semibold">Reporting someone?</h2>
              <p className="mt-1 text-sm leading-6 text-ink-600">
                The fastest route is the Report option on their profile, trip, match or message — it reaches moderators
                with the right context attached.
              </p>
            </div>
          </li>
          <li className="flex gap-4">
            <LifeBuoy className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
            <div>
              <h2 className="font-semibold">In danger?</h2>
              <p className="mt-1 text-sm leading-6 text-ink-600">
                Contact local emergency services first. WanderMatch is not an emergency service. See the{' '}
                <Link to="/safety" className="font-semibold text-brand-700 underline underline-offset-2">
                  safety centre
                </Link>
                .
              </p>
            </div>
          </li>
        </ul>
      </div>

      <Card className="p-6 sm:p-8">
        {mutation.isSuccess ? (
          <div role="status" className="flex flex-col items-center py-10 text-center">
            <CheckCircle2 className="size-14 text-brand-600" aria-hidden />
            <h2 className="mt-5 text-xl font-semibold">Message received</h2>
            <p className="mt-2 max-w-sm text-sm leading-6 text-ink-600">{mutation.data.message}</p>
            <Button
              variant="outline"
              className="mt-7"
              onClick={() => {
                mutation.reset();
                form.reset({ name: user?.name ?? '', email: user?.email ?? '', subject: '', message: '' });
              }}
            >
              Send another message
            </Button>
          </div>
        ) : (
          <form noValidate className="space-y-5" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}>
            <div className="stagger grid gap-5 sm:grid-cols-2">
              <TextField
                label="Your name"
                autoComplete="name"
                error={errors.name?.message}
                {...form.register('name')}
              />
              <TextField
                label="Email"
                type="email"
                autoComplete="email"
                error={errors.email?.message}
                {...form.register('email')}
              />
            </div>
            <TextField label="Subject" error={errors.subject?.message} {...form.register('subject')} />
            <TextAreaField
              label="Message"
              rows={6}
              maxLength={2000}
              error={errors.message?.message}
              hint="Please do not include passwords or payment details."
              {...form.register('message')}
            />
            <FormError message={mutation.isError ? errorMessage(mutation.error) : null} />
            <Button
              type="submit"
              size="lg"
              loading={mutation.isPending}
              leftIcon={<Send className="size-4" aria-hidden />}
            >
              Send message
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
