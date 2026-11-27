import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CalendarClock,
  CheckCheck,
  Heart,
  HeartCrack,
  Hourglass,
  Map,
  MessageCircle,
  Receipt,
  ShieldAlert,
  Sparkles,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { NotificationDTO, NotificationType } from '@wandermatch/shared';
import {
  Button,
  EmptyState,
  ErrorState,
  ListSkeleton,
  PageHeader,
  Pagination,
  Tabs,
  useToast,
} from '@/components/common';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { cn, timeAgo } from '@/lib/format';
import { qk } from '@/lib/queryClient';

const ICONS: Record<NotificationType, { icon: LucideIcon; tone: string }> = {
  MATCH_PROPOSAL: { icon: Sparkles, tone: 'bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white' },
  MATCH_ACCEPTED: { icon: Heart, tone: 'bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white' },
  MATCH_MUTUAL: { icon: Heart, tone: 'bg-coral-50 text-coral-700' },
  MATCH_REJECTED: { icon: HeartCrack, tone: 'bg-ink-100 text-ink-600' },
  MATCH_EXPIRED: { icon: Hourglass, tone: 'bg-ink-100 text-ink-600' },
  MATCH_ENDED: { icon: HeartCrack, tone: 'bg-ink-100 text-ink-600' },
  NEW_MESSAGE: { icon: MessageCircle, tone: 'bg-sky-50 text-sky-700' },
  TRIP_INVITATION: { icon: UserPlus, tone: 'bg-coral-50 text-coral-700' },
  TRIP_UPDATE: { icon: Map, tone: 'bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white' },
  ITINERARY_UPDATE: { icon: CalendarClock, tone: 'bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white' },
  EXPENSE_UPDATE: { icon: Receipt, tone: 'bg-amber-50 text-amber-800' },
  SAFETY_ALERT: { icon: ShieldAlert, tone: 'bg-red-50 text-red-700' },
  ACCOUNT_ALERT: { icon: ShieldAlert, tone: 'bg-red-50 text-red-700' },
};

type Filter = 'all' | 'unread';

export default function NotificationsPage() {
  useTitle('Notifications');
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const params = { page, limit: 15, ...(filter === 'unread' ? { unread: 'true' } : {}) };
  const query = useQuery({
    queryKey: qk.notifications(params),
    queryFn: () => api.getPage<NotificationDTO>('/notifications', params),
    placeholderData: (prev) => prev,
  });
  const unread = useQuery({
    queryKey: qk.unreadCount,
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['notifications'] });

  const readOne = useMutation({
    mutationFn: (id: string) => api.post(`/notifications/${id}/read`),
    onSettled: refresh,
  });
  const readAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: (res) => {
      toast.success(res.message);
      refresh();
    },
    onError: (err) => toast.error(err),
  });

  const open = (n: NotificationDTO) => {
    if (!n.read) readOne.mutate(n.id);
    if (n.link) navigate(n.link);
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle="Match proposals, messages and updates to your trips."
        actions={
          <Button
            variant="outline"
            disabled={!unread.data?.count}
            loading={readAll.isPending}
            leftIcon={<CheckCheck className="size-4" aria-hidden />}
            onClick={() => readAll.mutate()}
          >
            Mark all read
          </Button>
        }
      />
      <Tabs
        label="Notification filter"
        value={filter}
        onChange={(id) => {
          setFilter(id);
          setPage(1);
        }}
        items={[
          { id: 'all', label: 'All' },
          { id: 'unread', label: 'Unread', count: unread.data?.count ?? 0 },
        ]}
      />
      {query.isLoading ? (
        <ListSkeleton rows={5} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data!.items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={filter === 'unread' ? 'You are all caught up' : 'No notifications yet'}
          description={
            filter === 'unread'
              ? 'There is nothing unread.'
              : 'When something happens with your matches or trips, it will show up here.'
          }
        />
      ) : (
        <>
          <ul className="space-y-2.5">
            {query.data!.items.map((n) => {
              const { icon: Icon, tone } = ICONS[n.type] ?? { icon: Bell, tone: 'bg-ink-100 text-ink-600' };
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => open(n)}
                    className={cn(
                      'flex w-full items-start gap-4 rounded-2xl border p-4 text-left transition hover:shadow-card',
                      n.read ? 'border-ink-900/8 bg-white' : 'border-brand-200 bg-brand-50/50',
                    )}
                    aria-label={`${n.read ? '' : 'Unread: '}${n.title}`}
                  >
                    <span className={cn('inline-flex size-11 shrink-0 items-center justify-center rounded-2xl', tone)}>
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block text-sm text-ink-950', n.read ? 'font-semibold' : 'font-bold')}>
                        {n.title}
                      </span>
                      {n.body && (
                        <span className="mt-0.5 line-clamp-2 block text-sm leading-5 text-ink-600">{n.body}</span>
                      )}
                      <span className="mt-1 block text-xs text-ink-500">{timeAgo(n.createdAt)}</span>
                    </span>
                    {!n.read && <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-coral-500" aria-hidden />}
                  </button>
                </li>
              );
            })}
          </ul>
          <Pagination meta={query.data!.meta} onPage={setPage} />
        </>
      )}
    </>
  );
}
