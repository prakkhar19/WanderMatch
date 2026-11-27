import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, MailOpen, Map, MapPin, Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { TRIP_STATUSES, TRIP_STATUS_LABELS, TRIP_TYPES, TRIP_TYPE_LABELS, type TripDTO } from '@wandermatch/shared';
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  CardGridSkeleton,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  useToast,
} from '@/components/common';
import { SelectField, optionsFrom } from '@/components/forms';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { formatDateRange } from '@/lib/format';
import { qk } from '@/lib/queryClient';
import { TripCard } from './TripCard';

/** Accept / decline buttons shared by the trips list and the trip page. */
export function InvitationActions({ tripId, onDone }: { tripId: string; onDone?: (accepted: boolean) => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const respond = useMutation({
    mutationFn: (accept: boolean) => api.post(`/trip-members/${tripId}/respond`, { accept }),
    onSuccess: (res, accept) => {
      toast.success(res.message);
      for (const key of ['invitations', 'trips', 'trip', 'dashboard', 'notifications'])
        void queryClient.invalidateQueries({ queryKey: [key] });
      onDone?.(accept);
    },
    onError: (err) => toast.error(err),
  });
  return (
    <div className="flex gap-2">
      <Button
        size="sm"
        loading={respond.isPending && respond.variables === true}
        disabled={respond.isPending}
        onClick={() => respond.mutate(true)}
      >
        Accept
      </Button>
      <Button
        size="sm"
        variant="outline"
        loading={respond.isPending && respond.variables === false}
        disabled={respond.isPending}
        onClick={() => respond.mutate(false)}
      >
        Decline
      </Button>
    </div>
  );
}

function Invitations() {
  const query = useQuery({ queryKey: qk.invitations, queryFn: () => api.get<TripDTO[]>('/trips/invitations') });
  if (!query.data?.length) return null;
  return (
    <section aria-labelledby="invitations-heading" className="mb-8">
      <h2 id="invitations-heading" className="mb-3 flex items-center gap-2 text-lg font-semibold">
        <MailOpen className="size-5 text-coral-600" aria-hidden />
        Invitations waiting for you
      </h2>
      <ul className="space-y-3">
        {query.data.map((trip) => (
          <li key={trip.id}>
            <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar user={trip.creator} />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink-950">{trip.title}</p>
                  <p className="text-sm text-ink-600">
                    {trip.creator.name} invited you · <MapPin className="inline size-3.5" aria-hidden />{' '}
                    {trip.destination} · <CalendarDays className="inline size-3.5" aria-hidden />{' '}
                    {formatDateRange(trip.startDate, trip.endDate)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <ButtonLink to={`/trips/${trip.id}`} variant="ghost" size="sm">
                  View
                </ButtonLink>
                <InvitationActions tripId={trip.id} />
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function TripsPage() {
  useTitle('My trips');
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const type = params.get('type') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const filters = { status, type, page, limit: 9 };
  const query = useQuery({
    queryKey: qk.trips(filters),
    queryFn: () => api.getPage<TripDTO>('/trips', filters),
    placeholderData: (prev) => prev,
  });

  const update = (changes: Record<string, string>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        if (!('page' in changes)) next.delete('page');
        return next;
      },
      { replace: true },
    );
  const filtered = Boolean(status || type);

  return (
    <div>
      <PageHeader
        title="My trips"
        subtitle="Everything you are planning — solo, with friends, or with an Unknown Duo partner."
        actions={
          <ButtonLink to="/trips/create" leftIcon={<Plus className="size-4" aria-hidden />}>
            Create trip
          </ButtonLink>
        }
      />
      <Invitations />
      <div className="mb-6 grid max-w-xl gap-4 sm:grid-cols-2">
        <SelectField
          label="Status"
          placeholder="All statuses"
          value={status}
          onChange={(e) => update({ status: e.target.value })}
          options={optionsFrom(TRIP_STATUSES, TRIP_STATUS_LABELS)}
        />
        <SelectField
          label="Type"
          placeholder="All types"
          value={type}
          onChange={(e) => update({ type: e.target.value })}
          options={optionsFrom(TRIP_TYPES, TRIP_TYPE_LABELS)}
        />
      </div>
      {query.isLoading ? (
        <CardGridSkeleton />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data!.items.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={Map}
            title="No trips match those filters"
            action={<Button onClick={() => update({ status: '', type: '' })}>Clear filters</Button>}
          />
        ) : (
          <EmptyState
            icon={Map}
            title="You have not planned a trip yet"
            description="Create your first trip, or browse destinations for ideas."
            action={
              <>
                <ButtonLink to="/trips/create">Create a trip</ButtonLink>
                <ButtonLink to="/explore" variant="outline">
                  Explore destinations
                </ButtonLink>
              </>
            }
          />
        )
      ) : (
        <>
          <h2 className="sr-only">Your trips</h2>
          <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {query.data!.items.map((trip) => (
              <TripCard key={trip.id} trip={trip} />
            ))}
          </div>
          <Pagination meta={query.data!.meta} onPage={(p) => update({ page: String(p) })} />
        </>
      )}
    </div>
  );
}
