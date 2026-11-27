import { useQuery } from '@tanstack/react-query';
import { Heart, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { MatchDTO } from '@wandermatch/shared';
import { ButtonLink, EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination, Tabs } from '@/components/common';
import { useMe } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { MatchCard } from './MatchCard';
import { VerifyRequired } from './shared';

type Scope = 'active' | 'history';

export default function MatchesPage() {
  useTitle('Matches');
  const me = useMe();
  const [scope, setScope] = useState<Scope>('active');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: qk.matches(scope, page),
    queryFn: () => api.getPage<MatchDTO>('/matches', { scope, page, limit: 10 }),
    enabled: me.emailVerified,
    placeholderData: (prev) => prev,
  });

  return (
    <>
      <PageHeader
        title="Matches"
        subtitle="Proposals from Unknown Duo and the travellers you have matched with. Nothing moves forward unless you both say yes."
        actions={
          <ButtonLink to="/unknown-duo/create" leftIcon={<Sparkles className="size-4" aria-hidden />}>
            New request
          </ButtonLink>
        }
      />
      {!me.emailVerified ? (
        <VerifyRequired feature="matches" />
      ) : (
        <>
          <Tabs
            label="Match filter"
            value={scope}
            onChange={(id) => {
              setScope(id);
              setPage(1);
            }}
            items={[
              { id: 'active', label: 'Active' },
              { id: 'history', label: 'History' },
            ]}
          />
          {query.isLoading ? (
            <ListSkeleton rows={3} />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          ) : query.data!.items.length === 0 ? (
            <EmptyState
              icon={Heart}
              title={scope === 'active' ? 'No active matches yet' : 'No past matches'}
              description={
                scope === 'active'
                  ? 'Create an Unknown Duo request and we will propose the most compatible traveller as soon as one appears.'
                  : 'Declined, expired and ended matches will be listed here.'
              }
              action={
                scope === 'active' ? <ButtonLink to="/unknown-duo/create">Create a request</ButtonLink> : undefined
              }
            />
          ) : (
            <>
              <h2 className="sr-only">{scope === 'active' ? 'Active matches' : 'Past matches'}</h2>
              <ul className="space-y-4">
                {query.data!.items.map((m) => (
                  <li key={m.id}>
                    <MatchCard match={m} />
                  </li>
                ))}
              </ul>
              <Pagination meta={query.data!.meta} onPage={setPage} />
            </>
          )}
        </>
      )}
    </>
  );
}
