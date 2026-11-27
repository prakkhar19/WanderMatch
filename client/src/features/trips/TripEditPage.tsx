import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import type { TripDTO } from '@wandermatch/shared';
import { ButtonLink, EmptyState, ErrorState, PageHeader, PageSkeleton, useToast } from '@/components/common';
import { useTitle } from '@/hooks';
import { api, errorMessage } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { TripForm, tripToValues, type TripPayload } from './TripForm';

export default function TripEditPage() {
  useTitle('Edit trip');
  const { tripId = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: qk.trip(tripId), queryFn: () => api.get<TripDTO>(`/trips/${tripId}`) });

  const save = useMutation({
    mutationFn: (payload: TripPayload) => api.patch<TripDTO>(`/trips/${tripId}`, payload),
    onSuccess: (res) => {
      toast.success(res.message);
      queryClient.setQueryData(qk.trip(tripId), res.data);
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['trip-activity', tripId] });
      navigate(`/trips/${tripId}`);
    },
  });

  if (query.isLoading) return <PageSkeleton />;
  if (query.isError || !query.data) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const trip = query.data;
  const back = { to: `/trips/${tripId}`, label: trip.title };

  if (trip.myRole !== 'OWNER') {
    return (
      <EmptyState
        icon={Lock}
        title="Only the trip owner can edit this trip"
        description="Members can still add to the itinerary and expenses."
        action={<ButtonLink to={back.to}>Back to trip</ButtonLink>}
      />
    );
  }
  if (trip.status === 'CANCELLED' || trip.status === 'COMPLETED') {
    return (
      <EmptyState
        icon={Lock}
        title="This trip is closed"
        description="Cancelled and completed trips can no longer be edited. You can duplicate it to plan a new one."
        action={<ButtonLink to={back.to}>Back to trip</ButtonLink>}
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back={back} title="Edit trip" subtitle="Members are notified when the details change." />
      <TripForm
        mode="edit"
        initialValues={tripToValues(trip)}
        onSubmit={(payload) => save.mutate(payload)}
        submitting={save.isPending}
        serverError={save.isError ? errorMessage(save.error) : null}
        cancelTo={back.to}
      />
    </div>
  );
}
