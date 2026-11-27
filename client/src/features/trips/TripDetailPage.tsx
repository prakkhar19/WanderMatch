import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BedDouble,
  CalendarDays,
  Copy,
  EyeOff,
  Flag,
  Heart,
  ListChecks,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Receipt,
  Trash2,
  UserMinus,
  Users,
  Wallet,
} from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ACCOMMODATION_LABELS,
  INTEREST_LABELS,
  TRAVEL_STYLE_LABELS,
  TRIP_STATUS_LABELS,
  TRIP_TYPE_LABELS,
  emailField,
  type TripDTO,
  type TripMemberDTO,
  type TripStatus,
} from '@wandermatch/shared';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  ConfirmDialog,
  ErrorState,
  IconButton,
  Notice,
  PageHeader,
  PageSkeleton,
  SafeImage,
  useToast,
} from '@/components/common';
import { TextField } from '@/components/forms';
import { useAuth } from '@/features/auth/AuthContext';
import { SaveButton } from '@/features/explore/SaveButton';
import { ReportDialog } from '@/features/safety/ReportDialog';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { formatDateRange, money, plural } from '@/lib/format';
import { sized } from '@/lib/images';
import { qk } from '@/lib/queryClient';
import { ActivityHistory } from './ActivityHistory';
import { InvitationActions } from './TripsPage';
import { STATUS_TONE, TYPE_TONE } from './tripMeta';

function Fact({ icon: Icon, label, children }: { icon: typeof MapPin; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">{label}</p>
        <p className="text-sm font-semibold text-ink-950">{children}</p>
      </div>
    </div>
  );
}

function useTripMutation<T = unknown>(
  tripId: string,
  fn: (arg: T) => Promise<{ message: string }>,
  after?: () => void,
) {
  const toast = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (res) => {
      toast.success(res.message);
      for (const key of ['trip', 'trips', 'trip-activity', 'dashboard', 'discover'])
        void queryClient.invalidateQueries({ queryKey: [key] });
      void queryClient.invalidateQueries({ queryKey: qk.trip(tripId) });
      after?.();
    },
    onError: (err) => toast.error(err),
  });
}

function InviteForm({ trip }: { trip: TripDTO }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const invite = useTripMutation(
    trip.id,
    (value: string) => api.post(`/trip-members/${trip.id}/invite`, { email: value }),
    () => setEmail(''),
  );
  const occupied = (trip.members ?? []).length;
  const full = occupied >= trip.maxTravelers;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = emailField.safeParse(email);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Enter a valid email address');
    setError(undefined);
    invite.mutate(parsed.data);
  };
  if (full)
    return (
      <p className="mt-4 text-sm text-ink-600">
        Every place is taken or reserved by a pending invitation. Increase the group size to invite more people.
      </p>
    );
  return (
    <form
      onSubmit={submit}
      noValidate
      className="mt-5 flex flex-col gap-3 border-t border-ink-900/8 pt-5 sm:flex-row sm:items-start"
    >
      <TextField
        label="Invite a friend by email"
        type="email"
        autoComplete="off"
        placeholder="friend@example.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={error}
        hint="They need a WanderMatch account. For privacy we do not confirm whether an email is registered."
        className="flex-1"
      />
      <Button
        type="submit"
        loading={invite.isPending}
        leftIcon={<Mail className="size-4" aria-hidden />}
        className="sm:mt-7"
      >
        Send invite
      </Button>
    </form>
  );
}

function Members({ trip, isOwner, myId }: { trip: TripDTO; isOwner: boolean; myId: string }) {
  const [removing, setRemoving] = useState<TripMemberDTO | null>(null);
  const remove = useTripMutation(
    trip.id,
    (userId: string) => api.delete(`/trip-members/${trip.id}/members/${userId}`),
    () => setRemoving(null),
  );
  const closed = trip.status === 'CANCELLED' || trip.status === 'COMPLETED';
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Users className="size-5 text-brand-700" aria-hidden />
        Travellers
        <span className="text-sm font-normal text-ink-500">
          {trip.memberCount} of {trip.maxTravelers}
        </span>
      </h2>
      <ul className="mt-4 divide-y divide-ink-100">
        {(trip.members ?? []).map((m) => (
          <li key={m.id} className="flex items-center gap-3 py-3">
            <Avatar user={m.user} />
            <div className="min-w-0 flex-1">
              <Link
                to={m.user.id === myId ? '/profile' : `/profile/${m.user.id}`}
                className="block truncate font-semibold text-ink-950 hover:text-brand-700"
              >
                {m.user.name}
                {m.user.id === myId && <span className="font-normal text-ink-500"> (you)</span>}
              </Link>
              <p className="truncate text-sm text-ink-600">
                {[m.user.city, m.user.country].filter(Boolean).join(', ') || 'Traveller'}
              </p>
            </div>
            {m.status === 'INVITED' ? (
              <Badge tone="warning">Invited</Badge>
            ) : (
              <Badge tone={m.role === 'OWNER' ? 'brand' : 'neutral'}>{m.role === 'OWNER' ? 'Owner' : 'Member'}</Badge>
            )}
            {isOwner && m.role !== 'OWNER' && !trip.matchId && (
              <IconButton
                label={m.status === 'INVITED' ? `Cancel invitation for ${m.user.name}` : `Remove ${m.user.name}`}
                tone="danger"
                onClick={() => setRemoving(m)}
              >
                <UserMinus className="size-5" aria-hidden />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      {isOwner && trip.type === 'GROUP' && !closed && <InviteForm trip={trip} />}
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.user.id)}
        loading={remove.isPending}
        title={
          removing?.status === 'INVITED' ? 'Cancel this invitation?' : `Remove ${removing?.user.name ?? 'this member'}?`
        }
        description={
          removing?.status === 'INVITED'
            ? 'They will no longer be able to join this trip.'
            : 'They will lose access to the itinerary and expenses immediately. Expenses they were part of stay in the record.'
        }
        confirmLabel={removing?.status === 'INVITED' ? 'Cancel invitation' : 'Remove member'}
        cancelLabel="Keep"
      />
    </Card>
  );
}

type Pending = { kind: 'status'; status: TripStatus } | { kind: 'delete' } | { kind: 'leave' } | null;

const STATUS_COPY: Partial<
  Record<TripStatus, { button: string; title: string; description: string; variant: 'primary' | 'danger' }>
> = {
  OPEN: {
    button: 'Mark as open',
    title: 'Open this trip?',
    description: 'It becomes active, and visible in Explore if it is public.',
    variant: 'primary',
  },
  IN_PROGRESS: {
    button: 'Mark in progress',
    title: 'Mark this trip as in progress?',
    description: 'Use this once the trip has started. Members are notified.',
    variant: 'primary',
  },
  COMPLETED: {
    button: 'Mark completed',
    title: 'Mark this trip as completed?',
    description: 'Completed trips are kept for your records but can no longer be edited.',
    variant: 'primary',
  },
  CANCELLED: {
    button: 'Cancel trip',
    title: 'Cancel this trip?',
    description: 'Members are notified and the itinerary and expenses become read-only. This cannot be undone.',
    variant: 'danger',
  },
};
const NEXT: Record<TripStatus, TripStatus[]> = {
  DRAFT: ['OPEN', 'CANCELLED'],
  OPEN: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  FULL: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

function ManagePanel({ trip, isOwner }: { trip: TripDTO; isOwner: boolean }) {
  const navigate = useNavigate();
  const [pending, setPending] = useState<Pending>(null);
  const close = () => setPending(null);
  const setStatus = useTripMutation(trip.id, (status: TripStatus) => api.patch(`/trips/${trip.id}`, { status }), close);
  const duplicate = useTripMutation(trip.id, async () => {
    const res = await api.post<TripDTO>(`/trips/${trip.id}/duplicate`);
    navigate(`/trips/${res.data.id}`);
    return res;
  });
  const remove = useTripMutation(
    trip.id,
    async () => {
      const res = await api.delete(`/trips/${trip.id}`);
      navigate('/trips', { replace: true });
      return res;
    },
    close,
  );
  const leave = useTripMutation(
    trip.id,
    async () => {
      const res = await api.post(`/trip-members/${trip.id}/leave`);
      navigate('/trips', { replace: true });
      return res;
    },
    close,
  );
  const closed = trip.status === 'CANCELLED' || trip.status === 'COMPLETED';
  const statusCopy = pending?.kind === 'status' ? STATUS_COPY[pending.status] : undefined;

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="mb-4 text-lg font-semibold">Manage</h2>
      <div className="flex flex-col gap-2.5">
        {isOwner && !closed && (
          <ButtonLink
            to={`/trips/${trip.id}/edit`}
            variant="outline"
            leftIcon={<Pencil className="size-4" aria-hidden />}
          >
            Edit details
          </ButtonLink>
        )}
        {isOwner &&
          NEXT[trip.status].map((status) => (
            <Button
              key={status}
              variant={status === 'CANCELLED' ? 'ghost' : 'outline'}
              className={status === 'CANCELLED' ? 'text-red-700 hover:bg-red-50' : undefined}
              onClick={() => setPending({ kind: 'status', status })}
            >
              {STATUS_COPY[status]!.button}
            </Button>
          ))}
        <Button
          variant="outline"
          loading={duplicate.isPending}
          onClick={() => duplicate.mutate(undefined)}
          leftIcon={<Copy className="size-4" aria-hidden />}
        >
          Duplicate as draft
        </Button>
        {!isOwner && !trip.matchId && (
          <Button
            variant="ghost"
            className="text-red-700 hover:bg-red-50"
            onClick={() => setPending({ kind: 'leave' })}
            leftIcon={<LogOut className="size-4" aria-hidden />}
          >
            Leave trip
          </Button>
        )}
        {isOwner && (
          <Button
            variant="ghost"
            className="text-red-700 hover:bg-red-50"
            onClick={() => setPending({ kind: 'delete' })}
            leftIcon={<Trash2 className="size-4" aria-hidden />}
          >
            Delete trip
          </Button>
        )}
      </div>
      {trip.matchId && (
        <p className="mt-4 text-xs leading-5 text-ink-500">
          This is a shared Unknown Duo trip. To leave it, end the match from the match page.
        </p>
      )}

      <ConfirmDialog
        open={pending?.kind === 'status'}
        onClose={close}
        onConfirm={() => pending?.kind === 'status' && setStatus.mutate(pending.status)}
        loading={setStatus.isPending}
        title={statusCopy?.title ?? ''}
        description={statusCopy?.description}
        confirmLabel={statusCopy?.button}
        variant={statusCopy?.variant ?? 'primary'}
        cancelLabel="Not now"
      />
      <ConfirmDialog
        open={pending?.kind === 'delete'}
        onClose={close}
        onConfirm={() => remove.mutate(undefined)}
        loading={remove.isPending}
        title="Delete this trip permanently?"
        description="The trip, its itinerary, expenses and history are removed for every member. This cannot be undone."
        confirmLabel="Delete trip"
        cancelLabel="Keep trip"
      />
      <ConfirmDialog
        open={pending?.kind === 'leave'}
        onClose={close}
        onConfirm={() => leave.mutate(undefined)}
        loading={leave.isPending}
        title="Leave this trip?"
        description="You will lose access to its itinerary and expenses. The owner would need to invite you again."
        confirmLabel="Leave trip"
        cancelLabel="Stay"
      />
    </Card>
  );
}

export default function TripDetailPage() {
  const { tripId = '' } = useParams();
  const { user } = useAuth();
  const [reporting, setReporting] = useState(false);
  const query = useQuery({ queryKey: qk.trip(tripId), queryFn: () => api.get<TripDTO>(`/trips/${tripId}`) });
  const trip = query.data;
  useTitle(trip?.title ?? 'Trip');

  if (query.isLoading) return <PageSkeleton />;
  if (query.isError || !trip) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  const isMember = trip.myMembershipStatus === 'ACTIVE';
  const isInvited = trip.myMembershipStatus === 'INVITED';
  const isOwner = isMember && trip.myRole === 'OWNER';
  const closed = trip.status === 'CANCELLED';

  return (
    <div>
      <PageHeader
        back={
          isMember || isInvited
            ? { to: '/trips', label: 'My trips' }
            : { to: '/explore?tab=trips', label: 'Public trips' }
        }
        title={trip.title}
        eyebrow={
          <div className="flex flex-wrap gap-2">
            <Badge tone={TYPE_TONE[trip.type]}>{TRIP_TYPE_LABELS[trip.type]}</Badge>
            <Badge tone={STATUS_TONE[trip.status]}>{TRIP_STATUS_LABELS[trip.status]}</Badge>
            <Badge>{trip.visibility === 'PUBLIC' ? 'Public' : 'Private'}</Badge>
          </div>
        }
        actions={
          !isMember && user ? (
            <>
              <SaveButton kind="TRIP" id={trip.id} saved={Boolean(trip.saved)} name={trip.title} variant="button" />
              <Button
                variant="ghost"
                onClick={() => setReporting(true)}
                leftIcon={<Flag className="size-4" aria-hidden />}
              >
                Report
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="mb-6 space-y-3">
        {isInvited && (
          <Notice
            tone="brand"
            icon={Mail}
            title={`${trip.creator.name} invited you to this trip`}
            action={<InvitationActions tripId={trip.id} />}
          >
            Accept to see the itinerary and shared expenses and to plan together.
          </Notice>
        )}
        {trip.hiddenByModeration && (
          <Notice tone="warning" icon={EyeOff} title="Hidden from public discovery">
            Our moderation team has hidden this trip from Explore. Members can still use it. Contact us if you think
            this is a mistake.
          </Notice>
        )}
        {closed && isMember && (
          <Notice tone="warning" title="This trip was cancelled">
            Its itinerary and expenses are kept for reference but can no longer be changed.
          </Notice>
        )}
        {isMember && trip.matchId && (
          <Notice
            tone="brand"
            icon={Heart}
            title="Shared Unknown Duo trip"
            action={
              <ButtonLink to={`/matches/${trip.matchId}`} size="sm" variant="outline">
                View match
              </ButtonLink>
            }
          >
            You and your match plan this trip together. Meet in a public place first and keep your own bookings
            independent.
          </Notice>
        )}
      </div>

      <div className="stagger grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="overflow-hidden">
            <SafeImage
              src={sized(trip.imageUrl, 1200)}
              alt={`${trip.destination}, ${trip.country}`}
              label={trip.destination}
              loading="eager"
              className="h-48 w-full sm:h-64"
            />
            <div className="p-5 sm:p-6">
              <div className="stagger grid gap-5 sm:grid-cols-2">
                <Fact icon={MapPin} label="Destination">
                  {trip.destinationId ? (
                    <Link
                      to={`/destinations/${trip.destinationId}`}
                      className="underline decoration-ink-300 underline-offset-2 hover:text-brand-700"
                    >
                      {trip.destination}, {trip.country}
                    </Link>
                  ) : (
                    `${trip.destination}, ${trip.country}`
                  )}
                </Fact>
                <Fact icon={CalendarDays} label="Dates">
                  {formatDateRange(trip.startDate, trip.endDate)} · {plural(trip.days, 'day')}
                </Fact>
                <Fact icon={Wallet} label="Budget per person">
                  {trip.budgetMinor == null ? 'Not set' : money(trip.budgetMinor, trip.currency)}
                </Fact>
                <Fact icon={Users} label="Travellers">
                  {trip.memberCount} of {trip.maxTravelers}
                </Fact>
                {trip.travelStyle && (
                  <Fact icon={Heart} label="Travel style">
                    {TRAVEL_STYLE_LABELS[trip.travelStyle]}
                  </Fact>
                )}
                {trip.accommodation && (
                  <Fact icon={BedDouble} label="Accommodation">
                    {ACCOMMODATION_LABELS[trip.accommodation]}
                  </Fact>
                )}
              </div>
              {trip.description && (
                <div className="mt-6 border-t border-ink-900/8 pt-5">
                  <h2 className="mb-2 text-lg font-semibold">About this trip</h2>
                  <p className="leading-7 whitespace-pre-line text-ink-700">{trip.description}</p>
                </div>
              )}
              {trip.interests.length > 0 && (
                <ul className="mt-5 flex flex-wrap gap-2" aria-label="Interests">
                  {trip.interests.map((i) => (
                    <li key={i}>
                      <Badge tone="brand">{INTEREST_LABELS[i]}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          {isMember && (
            <div className="stagger grid gap-4 sm:grid-cols-2">
              <Link to={`/trips/${trip.id}/itinerary`} className="group rounded-[var(--radius-card)]">
                <Card interactive className="flex h-full items-center gap-4 p-5">
                  <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white">
                    <ListChecks className="size-6" aria-hidden />
                  </span>
                  <span>
                    <span className="block font-semibold text-ink-950 group-hover:text-brand-700">Itinerary</span>
                    <span className="block text-sm text-ink-600">Plan each day together</span>
                  </span>
                </Card>
              </Link>
              <Link to={`/trips/${trip.id}/expenses`} className="group rounded-[var(--radius-card)]">
                <Card interactive className="flex h-full items-center gap-4 p-5">
                  <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-coral-50 text-coral-700">
                    <Receipt className="size-6" aria-hidden />
                  </span>
                  <span>
                    <span className="block font-semibold text-ink-950 group-hover:text-brand-700">Expenses</span>
                    <span className="block text-sm text-ink-600">Track and split costs</span>
                  </span>
                </Card>
              </Link>
            </div>
          )}

          {isMember && user && <Members trip={trip} isOwner={isOwner} myId={user.id} />}
          {isMember && <ActivityHistory tripId={trip.id} />}
        </div>

        <aside className="space-y-6">
          <Card className="p-5 sm:p-6">
            <h2 className="mb-3 text-lg font-semibold">Organised by</h2>
            <div className="flex items-center gap-3">
              <Avatar user={trip.creator} size="lg" />
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink-950">{trip.creator.name}</p>
                <p className="truncate text-sm text-ink-600">
                  {[trip.creator.city, trip.creator.country].filter(Boolean).join(', ') || 'WanderMatch traveller'}
                </p>
                {user && trip.creator.id && trip.creator.id !== user.id && (
                  <Link
                    to={`/profile/${trip.creator.id}`}
                    className="text-sm font-semibold text-brand-700 underline underline-offset-2"
                  >
                    View profile
                  </Link>
                )}
              </div>
            </div>
            {!isMember && !isInvited && (
              <p className="mt-4 text-xs leading-5 text-ink-500">
                You are seeing the public summary of this trip. Itinerary, expenses and member details are visible to
                members only. WanderMatch cannot verify travellers — review our safety guidance before joining anyone.
              </p>
            )}
          </Card>
          {isMember && <ManagePanel trip={trip} isOwner={isOwner} />}
        </aside>
      </div>

      <ReportDialog open={reporting} onClose={() => setReporting(false)} targetType="TRIP" targetId={trip.id} />
    </div>
  );
}
