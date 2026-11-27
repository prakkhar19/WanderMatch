import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import type { TripActivityDTO } from '@wandermatch/shared';
import { Avatar, Card, ErrorState, ListSkeleton } from '@/components/common';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { qk } from '@/lib/queryClient';

/** Who changed what, newest first. Used on the trip page and in the itinerary / expense history panels. */
export function ActivityHistory({
  tripId,
  area,
  title = 'Recent activity',
  emptyText = 'Nothing has happened yet.',
}: {
  tripId: string;
  area?: 'TRIP' | 'MEMBERS' | 'ITINERARY' | 'EXPENSES';
  title?: string;
  emptyText?: string;
}) {
  const query = useQuery({
    queryKey: qk.tripActivity(tripId, area),
    queryFn: () => api.get<TripActivityDTO[]>(`/trips/${tripId}/activity`, { area }),
  });
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
        <History className="size-5 text-brand-700" aria-hidden />
        {title}
      </h2>
      {query.isLoading ? (
        <ListSkeleton rows={3} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data!.length === 0 ? (
        <p className="text-sm text-ink-600">{emptyText}</p>
      ) : (
        <ol className="space-y-3.5">
          {query.data!.slice(0, 15).map((item) => (
            <li key={item.id} className="flex items-start gap-3 text-sm">
              <Avatar user={item.actor} size="xs" className="mt-0.5" />
              <p className="min-w-0 leading-5 text-ink-700">
                <span className="font-semibold text-ink-950">{item.actor.name}</span> · {item.summary}
                <time dateTime={item.createdAt} className="block text-xs text-ink-500">
                  {timeAgo(item.createdAt)}
                </time>
              </p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
