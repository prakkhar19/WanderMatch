import { useQuery } from '@tanstack/react-query';
import { Gauge, ThumbsUp } from 'lucide-react';
import type { AdminAnalyticsDTO } from '@wandermatch/shared';
import { ErrorState, PageSkeleton, StatCard } from '@/components/common';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { BarList } from './shared';

export default function AdminAnalyticsPage() {
  useTitle('Admin · Analytics');
  const query = useQuery({
    queryKey: qk.admin('analytics'),
    queryFn: () => api.get<AdminAnalyticsDTO>('/admin/analytics'),
  });
  if (query.isLoading) return <PageSkeleton />;
  if (query.isError || !query.data) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const a = query.data;
  return (
    <>
      <h1 className="mb-2 font-display text-3xl font-bold">Analytics</h1>
      <p className="mb-6 text-sm text-ink-600">Live counts from the database. Nothing here is sampled or estimated.</p>
      <div className="stagger grid gap-4 sm:grid-cols-2">
        <StatCard
          label="Average compatibility score"
          value={a.averageMatchScore != null ? `${a.averageMatchScore}%` : '—'}
          icon={Gauge}
          hint={a.averageMatchScore == null ? 'No proposals yet' : 'Across every proposal created'}
        />
        <StatCard
          label="Mutual acceptance rate"
          value={a.acceptanceRate != null ? `${a.acceptanceRate}%` : '—'}
          icon={ThumbsUp}
          tone="coral"
          hint={
            a.acceptanceRate == null
              ? 'No decided proposals yet'
              : 'Of proposals that were accepted, declined or expired'
          }
        />
      </div>
      <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <BarList title="Matches by status" items={a.matchesByStatus} />
        <BarList title="Trips by type" items={a.tripsByType} />
        <BarList title="Trips by status" items={a.tripsByStatus} />
        <BarList title="Top destinations" items={a.topDestinations} raw />
        <BarList title="Reports by reason" items={a.reportsByReason} emptyText="No reports have been filed." />
      </div>
    </>
  );
}
