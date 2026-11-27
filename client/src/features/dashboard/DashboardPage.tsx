import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarDays, Heart, Map, MessageCircle, Plus, Sparkles, UserRound } from 'lucide-react';
import type { DashboardDTO, TripDTO } from '@wandermatch/shared';
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  Notice,
  PageSkeleton,
  StatCard,
  useToast,
} from '@/components/common';
import { useMe } from '@/features/auth/AuthContext';
import { DestinationCard } from '@/features/explore/DestinationCard';
import { TripCard } from '@/features/trips/TripCard';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { formatDateRange, plural } from '@/lib/format';
import { qk } from '@/lib/queryClient';

function Invitation({ trip }: { trip: TripDTO }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const respond = useMutation({
    mutationFn: (accept: boolean) => api.post(`/trip-members/${trip.id}/respond`, { accept }),
    onSuccess: (res) => {
      toast.success(res.message);
      for (const key of ['dashboard', 'invitations', 'trips', 'notifications'])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (err) => toast.error(err),
  });
  return (
    <li className="flex flex-col gap-4 rounded-2xl border border-coral-200 bg-coral-50/50 p-4 sm:flex-row sm:items-center">
      <Avatar user={trip.creator} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink-950">{trip.title}</p>
        <p className="text-sm text-ink-600">
          {trip.creator.name} invited you · {trip.destination}, {trip.country} ·{' '}
          {formatDateRange(trip.startDate, trip.endDate)}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <ButtonLink to={`/trips/${trip.id}`} size="sm" variant="ghost">
          View
        </ButtonLink>
        <Button size="sm" variant="outline" disabled={respond.isPending} onClick={() => respond.mutate(false)}>
          Decline
        </Button>
        <Button
          size="sm"
          loading={respond.isPending && respond.variables === true}
          disabled={respond.isPending}
          onClick={() => respond.mutate(true)}
        >
          Accept
        </Button>
      </div>
    </li>
  );
}

export default function DashboardPage() {
  useTitle('Dashboard');
  const me = useMe();
  const query = useQuery({ queryKey: qk.dashboard, queryFn: () => api.get<DashboardDTO>('/profiles/me/dashboard') });

  if (query.isLoading) return <PageSkeleton />;
  if (query.isError || !query.data) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const { counts, upcomingTrips, pendingInvitations, recommendedDestinations } = query.data;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <header className="mb-10 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="label-mono">{greeting}</p>
          <h1 className="mt-3 font-display text-5xl leading-[1] font-bold sm:text-7xl">
            Where to next, <span className="text-gradient">{me.name.split(' ')[0]}?</span>
          </h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <ButtonLink to="/trips/create" variant="outline" leftIcon={<Plus className="size-4" aria-hidden />}>
            New trip
          </ButtonLink>
          <ButtonLink to="/unknown-duo/create" leftIcon={<Sparkles className="size-4" aria-hidden />}>
            Find a travel partner
          </ButtonLink>
        </div>
      </header>

      {counts.pendingProposals > 0 && (
        <div className="mb-6">
          <Notice
            tone="brand"
            icon={Sparkles}
            title={`${plural(counts.pendingProposals, 'match proposal')} waiting for your decision`}
            action={
              <ButtonLink to="/matches" size="sm">
                Review now
              </ButtonLink>
            }
          >
            Proposals expire if they are not answered in time. Chat unlocks only when you both accept.
          </Notice>
        </div>
      )}

      <section aria-label="Your activity" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Trips" value={counts.trips} icon={Map} to="/trips" />
        <StatCard
          label="Active Duo requests"
          value={counts.activeRequests}
          icon={Sparkles}
          to="/unknown-duo"
          tone="coral"
          hint={counts.pendingProposals ? `${plural(counts.pendingProposals, 'proposal')} to review` : undefined}
        />
        <StatCard label="Mutual matches" value={counts.mutualMatches} icon={Heart} to="/matches" />
        <StatCard
          label="Unread messages"
          value={counts.unreadMessages}
          icon={MessageCircle}
          to="/chat"
          tone="ink"
          hint={counts.unreadNotifications ? `${plural(counts.unreadNotifications, 'unread notification')}` : undefined}
        />
      </section>

      {me.profileCompletion < 80 && (
        <Card className="mt-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white">
            <UserRound className="size-6" aria-hidden />
          </span>
          <div className="flex-1">
            <p className="font-semibold text-ink-950">Your profile is {me.profileCompletion}% complete</p>
            <p className="text-sm text-ink-600">A fuller profile helps potential travel partners say yes.</p>
            <div
              className="mt-2.5 h-2 max-w-sm overflow-hidden rounded-full bg-ink-100"
              role="progressbar"
              aria-valuenow={me.profileCompletion}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Profile completion"
            >
              <div className="h-full rounded-full bg-brand-500" style={{ width: `${me.profileCompletion}%` }} />
            </div>
          </div>
          <ButtonLink to="/profile/edit" variant="outline" size="sm">
            Complete profile
          </ButtonLink>
        </Card>
      )}

      {pendingInvitations.length > 0 && (
        <section className="mt-10" aria-labelledby="invitations-heading">
          <h2 id="invitations-heading" className="mb-4 flex items-center gap-2 text-xl font-semibold">
            <Bell className="size-5 text-coral-600" aria-hidden />
            Trip invitations
          </h2>
          <ul className="space-y-3">
            {pendingInvitations.map((t) => (
              <Invitation key={t.id} trip={t} />
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10" aria-labelledby="upcoming-heading">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="upcoming-heading" className="text-xl font-semibold">
            Upcoming trips
          </h2>
          <ButtonLink to="/trips" variant="ghost" size="sm">
            All trips
          </ButtonLink>
        </div>
        {upcomingTrips.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No upcoming trips"
            description="Plan a solo trip, start a group adventure, or let Unknown Duo find you a travel partner."
            action={<ButtonLink to="/trips/create">Plan a trip</ButtonLink>}
          />
        ) : (
          <div className="stagger grid gap-5 sm:grid-cols-2">
            {upcomingTrips.map((t) => (
              <TripCard key={t.id} trip={t} />
            ))}
          </div>
        )}
      </section>

      <section className="mt-10 overflow-hidden rounded-[var(--radius-card)] bg-ink-950 p-6 text-white sm:p-9">
        <div className="max-w-2xl">
          <p className="text-sm font-bold tracking-widest text-brand-300 uppercase">Unknown Duo</p>
          <h2 className="mt-2 font-display text-2xl font-bold text-white sm:text-3xl">
            One compatible stranger. Same place, same dates.
          </h2>
          <p className="mt-3 leading-7 text-ink-300">
            Tell us your destination, dates, budget and interests. We score every compatible traveller and introduce you
            to the best fit — and nothing unlocks unless you both accept.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <ButtonLink to="/unknown-duo/create" variant="white">
              Create a request
            </ButtonLink>
            <ButtonLink to="/unknown-duo" variant="ghost" className="text-white hover:bg-white/10">
              How it works
            </ButtonLink>
          </div>
        </div>
      </section>

      {recommendedDestinations.length > 0 && (
        <section className="mt-10" aria-labelledby="recommended-heading">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 id="recommended-heading" className="text-xl font-semibold">
                Recommended for you
              </h2>
              <p className="text-sm text-ink-600">
                {me.profile.interests.length
                  ? 'Based on the interests in your profile.'
                  : 'Popular with other travellers.'}
              </p>
            </div>
            <ButtonLink to="/explore" variant="ghost" size="sm">
              Explore all
            </ButtonLink>
          </div>
          <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {recommendedDestinations.map((d) => (
              <DestinationCard key={d.id} destination={d} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
