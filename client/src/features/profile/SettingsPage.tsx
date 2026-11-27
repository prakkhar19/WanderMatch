import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Globe2, KeyRound, Lock, ShieldOff, Trash2, UserX } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import {
  DEFAULT_TIMEZONE,
  LIMITS,
  PROFILE_VISIBILITIES,
  PROFILE_VISIBILITY_LABELS,
  changePasswordSchema,
  type CurrencyCode,
  type Me,
  type ProfileVisibility,
  type PublicUser,
  type SettingsInput,
} from '@wandermatch/shared';
import {
  Avatar,
  Button,
  Card,
  ErrorState,
  FormError,
  ListSkeleton,
  Modal,
  PageHeader,
  useToast,
  type ButtonProps,
} from '@/components/common';
import { SelectField, Switch, TextAreaField, optionsFrom } from '@/components/forms';
import { useAuth, useMe } from '@/features/auth/AuthContext';
import { PasswordField } from '@/features/auth/AuthShell';
import { useTitle } from '@/hooks';
import { api, errorMessage } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { currencyOptions } from './shared';

function Section({
  id,
  icon: Icon,
  title,
  description,
  children,
}: {
  id: string;
  icon: typeof Lock;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card className="p-6 sm:p-8">
      <section aria-labelledby={id}>
        <div className="flex items-start gap-4">
          <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white">
            <Icon className="size-5" aria-hidden />
          </span>
          <div>
            <h2 id={id} className="text-lg font-semibold">
              {title}
            </h2>
            {description && <p className="mt-0.5 text-sm leading-6 text-ink-600">{description}</p>}
          </div>
        </div>
        <div className="mt-5">{children}</div>
      </section>
    </Card>
  );
}

/** Settings save immediately; the cached user is replaced with the server's answer. */
function useSaveSettings() {
  const { setUser } = useAuth();
  const toast = useToast();
  return useMutation({
    mutationFn: (input: SettingsInput) => api.patch<Me>('/profiles/me/settings', input),
    onSuccess: (res) => {
      setUser(res.data);
      toast.success(res.message);
    },
    onError: (e) => toast.error(e),
  });
}

function timezones(current: string): string[] {
  let list: string[] = [];
  try {
    list = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
  } catch {
    list = [];
  }
  if (!list.length)
    list = [
      DEFAULT_TIMEZONE,
      'UTC',
      'Asia/Dubai',
      'Asia/Singapore',
      'Asia/Bangkok',
      'Asia/Tokyo',
      'Europe/London',
      'Europe/Paris',
      'America/New_York',
      'America/Los_Angeles',
      'Australia/Sydney',
    ];
  return [...new Set([current, DEFAULT_TIMEZONE, ...list])];
}

function PrivacySection() {
  const me = useMe();
  const save = useSaveSettings();
  const set = (privacy: NonNullable<SettingsInput['privacy']>) => save.mutate({ privacy });
  return (
    <Section
      id="privacy-heading"
      icon={Lock}
      title="Privacy"
      description="Control what other travellers can see. Your email and date of birth are never shown to anyone."
    >
      <SelectField
        label="Who can see my full profile"
        value={me.privacy.profileVisibility}
        disabled={save.isPending}
        options={optionsFrom(PROFILE_VISIBILITIES, PROFILE_VISIBILITY_LABELS)}
        onChange={(e) => set({ profileVisibility: e.target.value as ProfileVisibility })}
        hint="Everyone else sees only your first name and photo."
      />
      <div className="mt-3 divide-y divide-ink-100">
        <Switch
          label="Show my age"
          description="Your age in years — never your date of birth."
          checked={me.privacy.showAge}
          disabled={save.isPending}
          onChange={(v) => set({ showAge: v })}
        />
        <Switch
          label="Show my city"
          description="Your country is still shown if you have set one."
          checked={me.privacy.showCity}
          disabled={save.isPending}
          onChange={(v) => set({ showCity: v })}
        />
        <Switch
          label="Appear in Unknown Duo previews"
          description="When off, other travellers cannot browse you as a possible match. You can still receive proposals for your own requests."
          checked={me.privacy.discoverable}
          disabled={save.isPending}
          onChange={(v) => set({ discoverable: v })}
        />
      </div>
    </Section>
  );
}

function NotificationSection() {
  const me = useMe();
  const save = useSaveSettings();
  const prefs = me.notificationPrefs;
  const set = (notificationPrefs: NonNullable<SettingsInput['notificationPrefs']>) =>
    save.mutate({ notificationPrefs });
  return (
    <Section
      id="notifications-heading"
      icon={Bell}
      title="Notifications"
      description="Match proposals and safety or account alerts always appear in the app."
    >
      <h3 className="text-xs font-bold tracking-wider text-ink-500 uppercase">In the app</h3>
      <div className="divide-y divide-ink-100">
        <Switch
          label="New messages"
          description="A notification when a match sends you a message."
          checked={prefs.inAppMessages}
          disabled={save.isPending}
          onChange={(v) => set({ inAppMessages: v })}
        />
        <Switch
          label="Trip updates"
          description="Changes to shared trips, itineraries and expenses."
          checked={prefs.inAppTripUpdates}
          disabled={save.isPending}
          onChange={(v) => set({ inAppTripUpdates: v })}
        />
      </div>
      <h3 className="mt-6 text-xs font-bold tracking-wider text-ink-500 uppercase">By email</h3>
      <div className="divide-y divide-ink-100">
        <Switch
          label="Unknown Duo matches"
          description="New proposals and mutual matches."
          checked={prefs.emailMatches}
          disabled={save.isPending}
          onChange={(v) => set({ emailMatches: v })}
        />
        <Switch
          label="Trip invitations"
          description="When someone invites you to a group trip."
          checked={prefs.emailTripUpdates}
          disabled={save.isPending}
          onChange={(v) => set({ emailTripUpdates: v })}
        />
      </div>
      <p className="mt-3 text-xs leading-5 text-ink-500">
        Security emails such as verification and password-reset links, and safety or account notices, are always sent.
      </p>
    </Section>
  );
}

function RegionalSection() {
  const me = useMe();
  const save = useSaveSettings();
  const zones = useMemo(
    () => timezones(me.settings.timezone).map((z) => ({ value: z, label: z.replace(/_/g, ' ') })),
    [me.settings.timezone],
  );
  return (
    <Section
      id="regional-heading"
      icon={Globe2}
      title="Currency and timezone"
      description="Your default currency for budgets, and the timezone used for message and notification times."
    >
      <div className="stagger grid gap-5 sm:grid-cols-2">
        <SelectField
          label="Default currency"
          value={me.settings.currency}
          disabled={save.isPending}
          options={currencyOptions}
          onChange={(e) => save.mutate({ currency: e.target.value as CurrencyCode })}
        />
        <SelectField
          label="Timezone"
          value={me.settings.timezone}
          disabled={save.isPending}
          options={zones}
          onChange={(e) => save.mutate({ timezone: e.target.value })}
        />
      </div>
      <p className="mt-3 text-xs leading-5 text-ink-500">
        Trip dates are calendar dates and read the same in every timezone. Amounts are never converted between
        currencies.
      </p>
    </Section>
  );
}

const passwordSchema = changePasswordSchema
  .extend({ confirm: z.string().min(1, 'Please confirm your new password') })
  .refine((v) => v.newPassword === v.confirm, { message: 'The passwords do not match', path: ['confirm'] });

function PasswordSection() {
  const toast = useToast();
  const form = useForm({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const { errors } = form.formState;
  const mutation = useMutation({
    mutationFn: (v: { currentPassword: string; newPassword: string }) =>
      api.post('/auth/change-password', { currentPassword: v.currentPassword, newPassword: v.newPassword }),
    onSuccess: (res) => {
      toast.success(res.message);
      form.reset();
    },
  });
  return (
    <Section
      id="password-heading"
      icon={KeyRound}
      title="Password"
      description="Changing your password signs you out on every other device."
    >
      <form
        noValidate
        aria-label="Change password"
        className="max-w-md space-y-5"
        onSubmit={form.handleSubmit((v) => mutation.mutate(v))}
      >
        <PasswordField
          label="Current password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          {...form.register('currentPassword')}
        />
        <PasswordField
          label="New password"
          autoComplete="new-password"
          error={errors.newPassword?.message}
          hint={`At least ${LIMITS.passwordMin} characters, with a letter and a number.`}
          {...form.register('newPassword')}
        />
        <PasswordField
          label="Confirm new password"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...form.register('confirm')}
        />
        <FormError message={mutation.isError ? errorMessage(mutation.error) : null} />
        <Button type="submit" loading={mutation.isPending}>
          Change password
        </Button>
      </form>
    </Section>
  );
}

function BlockedSection() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: qk.blocked, queryFn: () => api.get<PublicUser[]>('/users/me/blocked') });
  const unblock = useMutation({
    mutationFn: (id: string) => api.delete(`/users/${id}/block`),
    onSuccess: (res, id) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: qk.blocked });
      void queryClient.invalidateQueries({ queryKey: qk.profile(id) });
    },
    onError: (e) => toast.error(e),
  });
  return (
    <Section
      id="blocked-heading"
      icon={UserX}
      title="Blocked travellers"
      description="People you have blocked cannot match with you, message you or see your profile and public trips."
    >
      {query.isLoading ? (
        <ListSkeleton rows={2} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data?.length ? (
        <p className="rounded-2xl border border-dashed border-ink-200 px-5 py-6 text-center text-sm text-ink-600">
          You have not blocked anyone.
        </p>
      ) : (
        <ul className="divide-y divide-ink-100">
          {query.data.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-4 py-3">
              <Link to={`/profile/${u.id}`} className="flex min-w-0 items-center gap-3 rounded-lg">
                <Avatar user={u} size="sm" />
                <span className="truncate text-sm font-semibold text-ink-900">{u.name}</span>
              </Link>
              <Button
                size="sm"
                variant="outline"
                loading={unblock.isPending && unblock.variables === u.id}
                leftIcon={<ShieldOff className="size-4" aria-hidden />}
                onClick={() => unblock.mutate(u.id)}
              >
                Unblock
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function DeleteSection() {
  const { logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const mutation = useMutation({
    mutationFn: () =>
      api.post('/auth/delete-account', { password, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
    onSuccess: async (res) => {
      toast.success(res.message);
      setOpen(false);
      // The server has already ended every session; this clears what the browser still holds.
      await logout().catch(() => undefined);
      navigate('/', { replace: true });
    },
  });
  const close = () => {
    setOpen(false);
    setPassword('');
    setReason('');
    mutation.reset();
  };
  const danger: ButtonProps['variant'] = 'danger';
  return (
    <Card className="border-red-100 p-6 sm:p-8">
      <section aria-labelledby="delete-heading">
        <h2 id="delete-heading" className="text-lg font-semibold text-red-800">
          Delete account
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-ink-600">
          Your account is deactivated straight away: you are signed out everywhere and removed from matching and chat.
          After 30 days your personal details are permanently anonymised. Messages others received and shared expense
          records remain, attributed to “Deleted traveller”.
        </p>
        <Button
          variant={danger}
          className="mt-5"
          leftIcon={<Trash2 className="size-4" aria-hidden />}
          onClick={() => setOpen(true)}
        >
          Delete my account
        </Button>
      </section>

      <Modal
        open={open}
        onClose={close}
        title="Delete your account?"
        description="This deactivates your account immediately. To reverse it within 30 days you will need to contact support."
        footer={
          <>
            <Button variant="outline" onClick={close} disabled={mutation.isPending}>
              Keep my account
            </Button>
            <Button
              variant="danger"
              disabled={!password}
              loading={mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              Delete account
            </Button>
          </>
        }
      >
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (password) mutation.mutate();
          }}
        >
          <PasswordField
            label="Confirm with your password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <TextAreaField
            label="Why are you leaving?"
            optional
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <FormError message={mutation.isError ? errorMessage(mutation.error) : null} />
        </form>
      </Modal>
    </Card>
  );
}

export default function SettingsPage() {
  useTitle('Settings');
  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Privacy, notifications and account security. Switches save as soon as you change them."
      />
      <div className="max-w-3xl space-y-6">
        <PrivacySection />
        <NotificationSection />
        <RegionalSection />
        <PasswordSection />
        <BlockedSection />
        <DeleteSection />
      </div>
    </>
  );
}
