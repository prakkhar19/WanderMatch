import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ACCOUNT_STATUSES, type AdminUserDTO } from '@wandermatch/shared';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  ListSkeleton,
  Modal,
  Pagination,
  Spinner,
  useToast,
} from '@/components/common';
import { SelectField, TextField } from '@/components/forms';
import { useMe } from '@/features/auth/AuthContext';
import { useDebounced, useTitle } from '@/hooks';
import { api, errorMessage } from '@/lib/api';
import { formatDate, timeAgo } from '@/lib/format';
import { qk } from '@/lib/queryClient';
import { ACCOUNT_TONE, FilterBar, ReasonDialog, TableCard, Td, label } from './shared';

type Target = 'ACTIVE' | 'SUSPENDED' | 'BANNED';
const COPY: Record<
  Target,
  { title: (n: string) => string; description: string; confirm: string; variant: 'danger' | 'primary' }
> = {
  SUSPENDED: {
    title: (n) => `Suspend ${n}?`,
    description: 'They are signed out everywhere, removed from matching and chat, and cannot sign in until restored.',
    confirm: 'Suspend account',
    variant: 'danger',
  },
  BANNED: {
    title: (n) => `Ban ${n}?`,
    description: 'The account is permanently disabled. Their matches end and they cannot sign in.',
    confirm: 'Ban account',
    variant: 'danger',
  },
  ACTIVE: {
    title: (n) => `Restore ${n}?`,
    description: 'The account becomes active again and the person is notified.',
    confirm: 'Restore account',
    variant: 'primary',
  },
};

function Inspect({
  userId,
  onClose,
  onAction,
}: {
  userId: string;
  onClose: () => void;
  onAction: (user: AdminUserDTO, status: Target) => void;
}) {
  const me = useMe();
  const query = useQuery({
    queryKey: qk.admin('user', userId),
    queryFn: () => api.get<AdminUserDTO>(`/admin/users/${userId}`),
  });
  const u = query.data;
  const rows: [string, string][] = u
    ? [
        ['Email', `${u.email}${u.emailVerified ? ' (verified)' : ' (not verified)'}`],
        ['Role', label(u.role)],
        ['Location', [u.city, u.country].filter(Boolean).join(', ') || '—'],
        ['Joined', formatDate(u.createdAt)],
        ['Last active', u.lastActiveAt ? timeAgo(u.lastActiveAt) : 'Never'],
        ['Trips created', String(u.tripCount ?? 0)],
        ['Reports against', String(u.reportCount ?? 0)],
      ]
    : [];
  const locked = !u || u.id === me.id || u.role === 'ADMIN' || u.status === 'DELETED';
  return (
    <Modal open onClose={onClose} title={u?.name ?? 'User'} size="md">
      {query.isLoading ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : query.isError || !u ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Badge tone={ACCOUNT_TONE[u.status]}>{label(u.status)}</Badge>
            {u.statusReason && <span className="text-sm text-ink-600">{u.statusReason}</span>}
          </div>
          <dl className="divide-y divide-ink-100 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-500">{k}</dt>
                <dd className="text-right font-medium break-all text-ink-900">{v}</dd>
              </div>
            ))}
          </dl>
          {locked ? (
            <p className="mt-5 text-sm text-ink-500">
              {u.id === me.id
                ? 'You cannot moderate your own account.'
                : u.role === 'ADMIN'
                  ? 'Administrator accounts cannot be moderated here.'
                  : 'This account has been deleted.'}
            </p>
          ) : (
            <div className="mt-5 flex flex-wrap gap-2.5">
              {u.status !== 'ACTIVE' && (
                <Button size="sm" onClick={() => onAction(u, 'ACTIVE')}>
                  Restore
                </Button>
              )}
              {u.status === 'ACTIVE' && (
                <Button size="sm" variant="outline" onClick={() => onAction(u, 'SUSPENDED')}>
                  Suspend
                </Button>
              )}
              {u.status !== 'BANNED' && (
                <Button size="sm" variant="danger" onClick={() => onAction(u, 'BANNED')}>
                  Ban
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

export default function AdminUsersPage() {
  useTitle('Admin · Users');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [inspect, setInspect] = useState<string | null>(null);
  const [action, setAction] = useState<{ user: AdminUserDTO; status: Target } | null>(null);
  const q = useDebounced(search.trim());
  useEffect(() => setPage(1), [q, status]);

  const params = { page, limit: 12, q, status };
  const query = useQuery({
    queryKey: qk.admin('users', params),
    queryFn: () => api.getPage<AdminUserDTO>('/admin/users', params),
    placeholderData: (prev) => prev,
  });
  const mutate = useMutation({
    mutationFn: (v: { id: string; status: Target; reason: string }) =>
      api.patch<AdminUserDTO>(`/admin/users/${v.id}/status`, { status: v.status, reason: v.reason }),
    onSuccess: (res) => {
      toast.success(res.message);
      setAction(null);
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });

  return (
    <>
      <h1 className="mb-6 font-display text-3xl font-semibold">Users</h1>
      <FilterBar>
        <TextField
          label="Search users"
          hideLabel
          type="search"
          placeholder="Search by name or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <SelectField
          label="Account status"
          hideLabel
          placeholder="All statuses"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          options={ACCOUNT_STATUSES.map((s) => ({ value: s, label: label(s) }))}
        />
      </FilterBar>
      {query.isLoading ? (
        <ListSkeleton rows={5} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data!.items.length === 0 ? (
        <EmptyState icon={Users} title="No users match" description="Try a different search or status filter." />
      ) : (
        <>
          <TableCard caption="Users" head={['User', 'Status', 'Location', 'Joined', 'Last active', 'Actions']}>
            {query.data!.items.map((u) => (
              <tr key={u.id}>
                <Td>
                  <p className="font-semibold text-ink-950">
                    {u.name} {u.role === 'ADMIN' && <Badge tone="dark">Admin</Badge>}
                  </p>
                  <p className="text-xs break-all text-ink-500">
                    {u.email}
                    {!u.emailVerified && ' · unverified'}
                  </p>
                </Td>
                <Td>
                  <Badge tone={ACCOUNT_TONE[u.status]}>{label(u.status)}</Badge>
                </Td>
                <Td className="text-ink-700">{[u.city, u.country].filter(Boolean).join(', ') || '—'}</Td>
                <Td className="whitespace-nowrap text-ink-700">{formatDate(u.createdAt)}</Td>
                <Td className="whitespace-nowrap text-ink-700">{u.lastActiveAt ? timeAgo(u.lastActiveAt) : '—'}</Td>
                <Td>
                  <Button size="sm" variant="outline" onClick={() => setInspect(u.id)} aria-label={`Inspect ${u.name}`}>
                    Inspect
                  </Button>
                </Td>
              </tr>
            ))}
          </TableCard>
          <Pagination meta={query.data!.meta} onPage={setPage} />
        </>
      )}

      {inspect && !action && (
        <Inspect
          userId={inspect}
          onClose={() => setInspect(null)}
          onAction={(user, next) => {
            mutate.reset();
            setAction({ user, status: next });
          }}
        />
      )}
      {action && (
        <ReasonDialog
          open
          onClose={() => setAction(null)}
          onSubmit={(reason) => mutate.mutate({ id: action.user.id, status: action.status, reason })}
          loading={mutate.isPending}
          error={mutate.isError ? errorMessage(mutate.error) : null}
          title={COPY[action.status].title(action.user.name)}
          description={COPY[action.status].description}
          confirmLabel={COPY[action.status].confirm}
          variant={COPY[action.status].variant}
        />
      )}
    </>
  );
}
