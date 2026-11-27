import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { REPORT_REASON_LABELS, REPORT_STATUSES, type ReportDTO, type ReportStatus } from '@wandermatch/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  FormError,
  ListSkeleton,
  Modal,
  Pagination,
  useToast,
  type Tone,
} from '@/components/common';
import { SelectField, TextAreaField } from '@/components/forms';
import { useMe } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/format';
import { qk } from '@/lib/queryClient';
import { ACCOUNT_TONE, label } from './shared';

const STATUS_TONE: Record<ReportStatus, Tone> = {
  PENDING: 'warning',
  IN_REVIEW: 'info',
  RESOLVED: 'success',
  DISMISSED: 'neutral',
};

function Detail({ report, onClose }: { report: ReportDTO; onClose: () => void }) {
  const me = useMe();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState(report);
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<ReportStatus>(report.status);
  const [resolution, setResolution] = useState(report.resolution);
  useEffect(() => {
    setCurrent(report);
    setStatus(report.status);
    setResolution(report.resolution);
  }, [report]);

  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<ReportDTO>(`/admin/reports/${report.id}`, body),
    onSuccess: (res) => {
      toast.success(res.message);
      setCurrent(res.data);
      setNote('');
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });
  const closing = status === 'RESOLVED' || status === 'DISMISSED';
  const mine = current.assignedTo?.id === me.id;

  return (
    <Modal open onClose={onClose} title={`${label(current.targetType)} report`} size="lg">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={STATUS_TONE[current.status]}>{label(current.status)}</Badge>
          <Badge>{REPORT_REASON_LABELS[current.reason]}</Badge>
          <span className="text-xs text-ink-500">Filed {formatDateTime(current.createdAt, me.settings.timezone)}</span>
        </div>

        <div className="rounded-2xl bg-sand-100 p-4 text-sm">
          <p className="mb-1 text-xs font-bold tracking-wide text-ink-500 uppercase">Reported content</p>
          <p className="break-words text-ink-900">{current.targetPreview || 'No preview available.'}</p>
          {current.description && (
            <>
              <p className="mt-3 mb-1 text-xs font-bold tracking-wide text-ink-500 uppercase">Reporter’s description</p>
              <p className="break-words whitespace-pre-wrap text-ink-900">{current.description}</p>
            </>
          )}
        </div>

        <div className="stagger grid gap-4 sm:grid-cols-2">
          <Card className="p-4 text-sm shadow-none">
            <p className="mb-1 text-xs font-bold tracking-wide text-ink-500 uppercase">Reporter</p>
            <p className="font-semibold text-ink-950">{current.reporter.name}</p>
            <p className="text-xs break-all text-ink-500">{current.reporter.email}</p>
            <p className="mt-2 text-xs text-ink-500">Never shown to the reported person.</p>
          </Card>
          <Card className="p-4 text-sm shadow-none">
            <p className="mb-1 text-xs font-bold tracking-wide text-ink-500 uppercase">Reported user</p>
            {current.reportedUser ? (
              <>
                <p className="font-semibold text-ink-950">
                  {current.reportedUser.name}{' '}
                  {current.reportedUser.status && (
                    <Badge tone={ACCOUNT_TONE[current.reportedUser.status]}>{label(current.reportedUser.status)}</Badge>
                  )}
                </p>
                <p className="text-xs break-all text-ink-500">{current.reportedUser.email}</p>
                {current.reportedUser.email && (
                  <Link
                    to={`/admin/users?q=${encodeURIComponent(current.reportedUser.email)}`}
                    className="mt-2 inline-block text-sm font-semibold text-brand-700 underline underline-offset-2"
                  >
                    Review or suspend this account
                  </Link>
                )}
              </>
            ) : (
              <p className="text-ink-500">Not linked to a user.</p>
            )}
          </Card>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink-900/8 px-4 py-3 text-sm">
          <span className="text-ink-700">
            {current.assignedTo ? `Assigned to ${mine ? 'you' : current.assignedTo.name}` : 'Unassigned'}
          </span>
          <Button
            size="sm"
            variant="outline"
            loading={update.isPending && update.variables?.assignToMe !== undefined}
            onClick={() => update.mutate({ assignToMe: !mine })}
          >
            {mine ? 'Unassign me' : 'Assign to me'}
          </Button>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold text-ink-900">Moderator notes</h3>
          {current.adminNotes.length === 0 ? (
            <p className="text-sm text-ink-500">No notes yet.</p>
          ) : (
            <ul className="space-y-2">
              {current.adminNotes.map((n, i) => (
                <li key={`${n.at}-${i}`} className="rounded-xl bg-ink-50 px-3.5 py-2.5 text-sm">
                  <p className="break-words whitespace-pre-wrap text-ink-900">{n.note}</p>
                  <p className="mt-1 text-xs text-ink-500">
                    {n.author} · {timeAgo(n.at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 space-y-2">
            <TextAreaField
              label="Add a note"
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={note.trim().length < 2}
              loading={update.isPending && typeof update.variables?.note === 'string'}
              onClick={() => update.mutate({ note: note.trim() })}
            >
              Add note
            </Button>
          </div>
        </div>

        <div className="space-y-3 border-t border-ink-900/8 pt-5">
          <h3 className="text-sm font-semibold text-ink-900">Status</h3>
          <SelectField
            label="Report status"
            hideLabel
            value={status}
            onChange={(e) => setStatus(e.target.value as ReportStatus)}
            options={REPORT_STATUSES.map((s) => ({ value: s, label: label(s) }))}
          />
          {closing && (
            <TextAreaField
              label="Resolution summary"
              rows={2}
              maxLength={1000}
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
              hint="Required to close a report. What was decided and why."
            />
          )}
          <FormError message={update.isError ? errorMessage(update.error) : null} />
          <Button
            disabled={
              (status === current.status && resolution === current.resolution) || (closing && !resolution.trim())
            }
            loading={update.isPending && update.variables?.status !== undefined}
            onClick={() => update.mutate({ status, ...(closing ? { resolution: resolution.trim() } : {}) })}
          >
            Save status
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default function AdminReportsPage() {
  useTitle('Admin · Reports');
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const params = { page, limit: 10, status };
  const query = useQuery({
    queryKey: qk.admin('reports', params),
    queryFn: () => api.getPage<ReportDTO>('/admin/reports', params),
    placeholderData: (prev) => prev,
  });
  const [selected, setSelected] = useState<ReportDTO | null>(null);
  // Keep the open report in sync with refreshed list data, but keep showing it if it left the filter.
  useEffect(() => {
    const fresh = query.data?.items.find((r) => r.id === openId);
    if (fresh) setSelected(fresh);
  }, [query.data, openId]);

  return (
    <>
      <h1 className="mb-6 font-display text-3xl font-bold">Reports</h1>
      <div className="mb-5 max-w-xs">
        <SelectField
          label="Report status"
          hideLabel
          placeholder="All reports"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          options={REPORT_STATUSES.map((s) => ({ value: s, label: label(s) }))}
        />
      </div>
      {query.isLoading ? (
        <ListSkeleton rows={4} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data!.items.length === 0 ? (
        <EmptyState
          icon={Flag}
          title="Nothing in this queue"
          description={
            status === 'PENDING' ? 'There are no reports waiting for review.' : 'No reports match this filter.'
          }
        />
      ) : (
        <>
          <ul className="space-y-3">
            {query.data!.items.map((r) => (
              <li key={r.id}>
                <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <Badge tone={STATUS_TONE[r.status]}>{label(r.status)}</Badge>
                      <Badge>{label(r.targetType)}</Badge>
                      <span className="text-sm font-semibold text-ink-950">{REPORT_REASON_LABELS[r.reason]}</span>
                    </div>
                    <p className="truncate text-sm text-ink-700">
                      {r.targetPreview || r.description || 'No details provided'}
                    </p>
                    <p className="mt-1 text-xs text-ink-500">
                      {r.reportedUser ? `About ${r.reportedUser.name}` : 'No user linked'} · reported by{' '}
                      {r.reporter.name} · {timeAgo(r.createdAt)}
                      {r.assignedTo ? ` · assigned to ${r.assignedTo.name}` : ''}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setOpenId(r.id);
                      setSelected(r);
                    }}
                  >
                    Review
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination meta={query.data!.meta} onPage={setPage} />
        </>
      )}
      {selected && openId && (
        <Detail
          report={selected}
          onClose={() => {
            setOpenId(null);
            setSelected(null);
          }}
        />
      )}
    </>
  );
}
