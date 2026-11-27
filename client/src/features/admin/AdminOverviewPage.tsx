import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Flag, Heart, Map, Sparkles, UserCheck, Users } from 'lucide-react';
import type { AdminOverviewDTO, AuditLogDTO } from '@wandermatch/shared';
import { Card, ErrorState, ListSkeleton, PageSkeleton, StatCard } from '@/components/common';
import { useMe } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { qk } from '@/lib/queryClient';

const SERIES = [
  { key: 'signups', label: 'Sign-ups', className: 'fill-brand-500', swatch: 'bg-brand-500' },
  { key: 'trips', label: 'Trips', className: 'fill-ink-700', swatch: 'bg-ink-700' },
  { key: 'matches', label: 'Match proposals', className: 'fill-coral-500', swatch: 'bg-coral-500' },
] as const;

function TrendChart({ trends }: { trends: AdminOverviewDTO['trends'] }) {
  const max = Math.max(1, ...trends.flatMap((t) => [t.signups, t.trips, t.matches]));
  const W = 700;
  const H = 180;
  const group = W / trends.length;
  const bar = Math.min(12, (group - 8) / 3);
  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Activity, last {trends.length} days</h2>
        <ul className="flex flex-wrap gap-4 text-xs text-ink-600">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className={`size-2.5 rounded-sm ${s.swatch}`} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H + 24}`}
        className="w-full"
        role="img"
        aria-label={`Bar chart of daily sign-ups, trips and match proposals for the last ${trends.length} days. The same data is in the table below.`}
      >
        <line x1="0" y1={H} x2={W} y2={H} className="stroke-ink-200" />
        {trends.map((t, i) => (
          <g key={t.date} transform={`translate(${i * group + (group - bar * 3 - 4) / 2},0)`}>
            {SERIES.map((s, j) => {
              const h = (t[s.key] / max) * (H - 10);
              return (
                <rect key={s.key} x={j * (bar + 2)} y={H - h} width={bar} height={h} rx="2" className={s.className}>
                  <title>{`${formatDate(t.date, { day: 'numeric', month: 'short' })}: ${t[s.key]} ${s.label.toLowerCase()}`}</title>
                </rect>
              );
            })}
            {i % 2 === 0 && (
              <text x={(bar * 3 + 4) / 2} y={H + 16} textAnchor="middle" className="fill-ink-500 text-[10px]">
                {formatDate(t.date, { day: 'numeric', month: 'short' })}
              </text>
            )}
          </g>
        ))}
      </svg>
      <details className="mt-3 text-sm">
        <summary className="font-semibold text-brand-700">Show data table</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-sm">
            <caption className="sr-only">Daily activity</caption>
            <thead className="text-xs text-ink-500 uppercase">
              <tr>
                <th scope="col" className="py-1.5 pr-4">
                  Date
                </th>
                {SERIES.map((s) => (
                  <th key={s.key} scope="col" className="py-1.5 pr-4">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {trends.map((t) => (
                <tr key={t.date}>
                  <th scope="row" className="py-1.5 pr-4 font-medium text-ink-800">
                    {formatDate(t.date)}
                  </th>
                  {SERIES.map((s) => (
                    <td key={s.key} className="py-1.5 pr-4">
                      {t[s.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  );
}

export default function AdminOverviewPage() {
  useTitle('Admin overview');
  const me = useMe();
  const overview = useQuery({
    queryKey: qk.admin('overview'),
    queryFn: () => api.get<AdminOverviewDTO>('/admin/overview'),
  });
  const audit = useQuery({
    queryKey: qk.admin('audit', { limit: 8 }),
    queryFn: () => api.getPage<AuditLogDTO>('/admin/audit-logs', { limit: 8 }),
  });

  if (overview.isLoading) return <PageSkeleton />;
  if (overview.isError || !overview.data)
    return <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />;
  const o = overview.data;
  return (
    <>
      <h1 className="mb-6 font-display text-3xl font-bold">Overview</h1>
      <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Registered users" value={o.users} icon={Users} to="/admin/users" />
        <StatCard label="Active in last 30 days" value={o.activeUsers} icon={UserCheck} tone="ink" />
        <StatCard label="Trips" value={o.trips} icon={Map} to="/admin/trips" hint={`${o.completedTrips} completed`} />
        <StatCard label="Pending reports" value={o.pendingReports} icon={Flag} to="/admin/reports" tone="coral" />
        <StatCard label="Active matching requests" value={o.activeMatchRequests} icon={Sparkles} />
        <StatCard label="Successful matches" value={o.successfulMatches} icon={Heart} to="/admin/matches" />
        <StatCard label="Completed trips" value={o.completedTrips} icon={CheckCircle2} tone="ink" />
      </div>
      <div className="mt-6">
        <TrendChart trends={o.trends} />
      </div>
      <Card className="mt-6 p-5 sm:p-6">
        <h2 className="mb-4 text-lg font-semibold">Recent admin activity</h2>
        {audit.isLoading ? (
          <ListSkeleton rows={3} />
        ) : audit.isError ? (
          <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />
        ) : audit.data!.items.length === 0 ? (
          <p className="text-sm text-ink-500">No moderation actions have been recorded yet.</p>
        ) : (
          <ul className="divide-y divide-ink-100">
            {audit.data!.items.map((log) => (
              <li
                key={log.id}
                className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <span>
                  <span className="font-semibold text-ink-950">{log.actor}</span>{' '}
                  <code className="rounded bg-ink-100 px-1.5 py-0.5 text-xs text-ink-800">{log.action}</code>{' '}
                  <span className="text-ink-600">
                    on {log.targetType.toLowerCase()} …{log.targetId.slice(-6)}
                  </span>
                </span>
                <time dateTime={log.createdAt} className="text-xs text-ink-500">
                  {formatDateTime(log.createdAt, me.settings.timezone)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
