import { useQuery } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { useState } from 'react';
import { MATCH_STATUSES, MATCH_STATUS_LABELS, type AdminMatchDTO } from '@wandermatch/shared';
import { Badge, EmptyState, ErrorState, ListSkeleton, Pagination } from '@/components/common';
import { SelectField } from '@/components/forms';
import { useMe } from '@/features/auth/AuthContext';
import { MATCH_TONE } from '@/features/matching/shared';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { qk } from '@/lib/queryClient';
import { TableCard, Td, label } from './shared';

export default function AdminMatchesPage() {
  useTitle('Admin · Matches');
  const me = useMe();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const params = { page, limit: 12, status };
  const query = useQuery({
    queryKey: qk.admin('matches', params),
    queryFn: () => api.getPage<AdminMatchDTO>('/admin/matches', params),
    placeholderData: (prev) => prev,
  });

  return (
    <>
      <h1 className="mb-6 font-display text-3xl font-semibold">Matches</h1>
      <div className="mb-5 max-w-xs">
        <SelectField
          label="Match status"
          hideLabel
          placeholder="All statuses"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          options={MATCH_STATUSES.map((s) => ({ value: s, label: MATCH_STATUS_LABELS[s] }))}
        />
      </div>
      {query.isLoading ? (
        <ListSkeleton rows={5} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data!.items.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="No match records"
          description="Proposals appear here as soon as the matching engine creates them."
        />
      ) : (
        <>
          <TableCard
            caption="Match records"
            head={['Destination', 'Participants', 'Score', 'Status', 'Why they matched', 'Created']}
          >
            {query.data!.items.map((m) => (
              <tr key={m.id}>
                <Td className="font-semibold text-ink-950">{m.destination || '—'}</Td>
                <Td>
                  <ul className="space-y-1.5">
                    {m.participants.map((p) => (
                      <li key={p.id}>
                        <span className="text-ink-900">{p.name}</span>{' '}
                        <Badge
                          tone={
                            p.decision === 'ACCEPTED' ? 'success' : p.decision === 'REJECTED' ? 'danger' : 'neutral'
                          }
                        >
                          {label(p.decision)}
                        </Badge>
                        <span className="block text-xs break-all text-ink-500">{p.email}</span>
                      </li>
                    ))}
                  </ul>
                </Td>
                <Td className="font-bold text-ink-950">{m.score}%</Td>
                <Td>
                  <Badge tone={MATCH_TONE[m.status]}>{MATCH_STATUS_LABELS[m.status]}</Badge>
                  {m.closedReason && <p className="mt-1 text-xs text-ink-500">{label(m.closedReason)}</p>}
                </Td>
                <Td>
                  <ul className="max-w-64 list-disc space-y-0.5 pl-4 text-xs text-ink-600">
                    {m.explanations.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </Td>
                <Td className="text-xs whitespace-nowrap text-ink-600">
                  {formatDateTime(m.createdAt, me.settings.timezone)}
                </Td>
              </tr>
            ))}
          </TableCard>
          <Pagination meta={query.data!.meta} onPage={setPage} />
        </>
      )}
    </>
  );
}
