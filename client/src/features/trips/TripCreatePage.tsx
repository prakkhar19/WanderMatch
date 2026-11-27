import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import type { TripDTO } from '@wandermatch/shared';
import { PageHeader, useToast } from '@/components/common';
import { useMe } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { api, errorMessage } from '@/lib/api';
import { TripForm, emptyTripValues, type TripPayload } from './TripForm';

export default function TripCreatePage() {
  useTitle('Create a trip');
  const me = useMe();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const destinationId = params.get('destinationId') ?? '';
  const destination = params.get('destination') ?? '';
  const country = params.get('country') ?? '';
  const prefill =
    /^[a-f0-9]{24}$/i.test(destinationId) && destination && country ? { destinationId, destination, country } : null;

  const create = useMutation({
    mutationFn: (payload: TripPayload) => api.post<TripDTO>('/trips', payload),
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/trips/${res.data.id}`);
    },
  });

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={{ to: '/trips', label: 'My trips' }}
        title="Create a trip"
        subtitle="Start with the essentials — you can add the itinerary and expenses afterwards."
      />
      <TripForm
        mode="create"
        initialValues={{
          ...emptyTripValues(me.settings.currency),
          destination: destination.slice(0, 80),
          country: country.slice(0, 80),
          title: destination ? `Trip to ${destination}`.slice(0, 100) : '',
        }}
        prefill={prefill}
        onSubmit={(payload) => create.mutate(payload)}
        submitting={create.isPending}
        serverError={create.isError ? errorMessage(create.error) : null}
        cancelTo="/trips"
      />
    </div>
  );
}
