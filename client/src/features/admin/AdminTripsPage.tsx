import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Map } from 'lucide-react';
import { useEffect, useState } from 'react';
import { TRIP_STATUSES, TRIP_STATUS_LABELS, TRIP_TYPE_LABELS, type AdminTripDTO } from '@wandermatch/shared';
import { Badge, Button, EmptyState, ErrorState, ListSkeleton, Pagination, useToast } from '@/components/common';
import { SelectField, TextField } from '@/components/forms';
import { useDebounced, useTitle } from '@/hooks';
import { api, errorMessage } from '@/lib/api';
import { formatDateRange } from '@/lib/format';
import { qk } from '@/lib/queryClient';
import { FilterBar, ReasonDialog, TableCard, Td } from './shared';

export default function AdminTripsPage() {
  useTitle('Admin · Trips');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<AdminTripDTO | null>(null);
  const q = useDebounced(search.trim());
  useEffect(() => setPage(1), [q, status]);

  const params = { page, limit: 12, q, status };
  const query = useQuery({
    queryKey: qk.admin('trips', params),
    queryFn: () => api.getPage<AdminTripDTO>('/admin/trips', params),
    placeholderData: (prev) => prev,
  });
  const moderate = useMutation({
    mutationFn: (v: { id: string; hidden: boolean; reason: string }) =>
      api.patch(`/admin/trips/${v.id}/moderation`, { hidden: v.hidden, reason: v.reason }),
    onSuccess: (res) => {
      toast.success(res.message);
      setTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });

  return (
    <>
      <h1 className="mb-6 font-display text-3xl font-semibold">Trips</h1>
      <FilterBar>
        <TextField
          label="Search trips"
          hideLabel
          type="search"
          placeholder="Search by title, destination or country"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <SelectField
          label="Trip status"
          hideLabel
          placeholder="All trips"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          options={[
            { value: 'HIDDEN', label: 'Hidden by moderation' },
            ...TRIP_STATUSES.map((s) => ({ value: s, label: TRIP_STATUS_LABELS[s] })),
          ]}
        />
      </FilterBar>
      {query.isLoading ? (
        <ListSkeleton rows={5} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data!.items.length === 0 ? (
        <EmptyState icon={Map} title="No trips match" description="Try a different search or filter." />
      ) : (
        <>
          <TableCard caption="Trips" head={['Trip', 'Owner', 'Dates', 'Members', 'State', 'Moderation']}>
            {query.data!.items.map((t) => (
              <tr key={t.id}>
                <Td>
                  <p className="font-semibold text-ink-950">{t.title}</p>
                  <p className="text-xs text-ink-500">
                    {t.destination}, {t.country} · {TRIP_TYPE_LABELS[t.type]}
                  </p>
                </Td>
                <Td>
                  <p className="text-ink-900">{t.creator.name}</p>
                  <p className="text-xs break-all text-ink-500">{t.creator.email}</p>
                </Td>
                <Td className="whitespace-nowrap text-ink-700">{formatDateRange(t.startDate, t.endDate)}</Td>
                <Td className="text-ink-700">
                  {t.memberCount}/{t.maxTravelers}
                </Td>
                <Td>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge>{TRIP_STATUS_LABELS[t.status]}</Badge>
                    <Badge tone={t.visibility === 'PUBLIC' ? 'info' : 'neutral'}>
                      {t.visibility === 'PUBLIC' ? 'Public' : 'Private'}
                    </Badge>
                    {t.hidden && <Badge tone="danger">Hidden</Badge>}
                  </div>
                  {t.hidden && t.hiddenReason && <p className="mt-1 max-w-56 text-xs text-ink-500">{t.hiddenReason}</p>}
                </Td>
                <Td>
                  <Button
                    size="sm"
                    variant={t.hidden ? 'outline' : 'danger'}
                    aria-label={`${t.hidden ? 'Unhide' : 'Hide'} ${t.title}`}
                    onClick={() => {
                      moderate.reset();
                      setTarget(t);
                    }}
                  >
                    {t.hidden ? 'Unhide' : 'Hide'}
                  </Button>
                </Td>
              </tr>
            ))}
          </TableCard>
          <Pagination meta={query.data!.meta} onPage={setPage} />
        </>
      )}
      {target && (
        <ReasonDialog
          open
          onClose={() => setTarget(null)}
          onSubmit={(reason) => moderate.mutate({ id: target.id, hidden: !target.hidden, reason })}
          loading={moderate.isPending}
          error={moderate.isError ? errorMessage(moderate.error) : null}
          title={target.hidden ? `Restore "${target.title}" to discovery?` : `Hide "${target.title}" from discovery?`}
          description={
            target.hidden
              ? 'The trip becomes visible in public discovery again and the owner is notified.'
              : 'The trip is removed from public discovery. Members keep their planning data and the owner is notified with your reason.'
          }
          confirmLabel={target.hidden ? 'Unhide trip' : 'Hide trip'}
          variant={target.hidden ? 'primary' : 'danger'}
        />
      )}
    </>
  );
}
