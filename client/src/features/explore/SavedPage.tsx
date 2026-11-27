import { useQuery } from '@tanstack/react-query';
import { Bookmark, Compass } from 'lucide-react';
import { useState } from 'react';
import type { DestinationDTO, TripDTO } from '@wandermatch/shared';
import { ButtonLink, CardGridSkeleton, EmptyState, ErrorState, PageHeader, Tabs } from '@/components/common';
import { TripCard } from '@/features/trips/TripCard';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { DestinationCard } from './DestinationCard';

type Tab = 'trips' | 'destinations';

export default function SavedPage() {
  useTitle('Saved');
  const [tab, setTab] = useState<Tab>('trips');
  const trips = useQuery({ queryKey: qk.savedTrips, queryFn: () => api.get<TripDTO[]>('/trips/saved') });
  const destinations = useQuery({
    queryKey: qk.savedDestinations,
    queryFn: () => api.get<DestinationDTO[]>('/destinations/saved'),
  });
  const active = tab === 'trips' ? trips : destinations;

  return (
    <div>
      <PageHeader
        title="Saved"
        subtitle="Trips and destinations you have bookmarked. Use the bookmark on any card to remove it."
      />
      <Tabs<Tab>
        label="Saved items"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'trips', label: 'Trips', count: trips.data?.length ?? 0 },
          { id: 'destinations', label: 'Destinations', count: destinations.data?.length ?? 0 },
        ]}
      />
      <div role="tabpanel" aria-label={tab === 'trips' ? 'Saved trips' : 'Saved destinations'}>
        {active.isLoading ? (
          <CardGridSkeleton count={3} />
        ) : active.isError ? (
          <ErrorState error={active.error} onRetry={() => void active.refetch()} />
        ) : tab === 'trips' ? (
          trips.data!.length === 0 ? (
            <EmptyState
              icon={Bookmark}
              title="No saved trips yet"
              description="Save public trips you are curious about and they will wait for you here. Trips that later become private drop off this list."
              action={<ButtonLink to="/explore?tab=trips">Browse public trips</ButtonLink>}
            />
          ) : (
            <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <h2 className="sr-only">Saved trips</h2>
              {trips.data!.map((t) => (
                <TripCard key={t.id} trip={t} />
              ))}
            </div>
          )
        ) : destinations.data!.length === 0 ? (
          <EmptyState
            icon={Compass}
            title="No saved destinations yet"
            description="Bookmark places you would like to visit to build your shortlist."
            action={<ButtonLink to="/explore">Explore destinations</ButtonLink>}
          />
        ) : (
          <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {destinations.data!.map((d) => (
              <DestinationCard key={d.id} destination={d} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
