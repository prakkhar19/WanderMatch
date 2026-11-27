import { useMutation, useQuery } from '@tanstack/react-query';
import { ChevronDown, Clock, Handshake, Search, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { MATCH_REQUEST_STATUS_LABELS, type CandidateDTO, type MatchRequestDTO } from '@wandermatch/shared';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  ListSkeleton,
  PageHeader,
  Spinner,
  useToast,
} from '@/components/common';
import { useMe } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { cn, formatDate, timeLeft } from '@/lib/format';
import { qk } from '@/lib/queryClient';
import { Explanations, ScoreRing } from './CompatibilityBreakdown';
import { REQUEST_TONE, RequestFacts, VerifyRequired, useInvalidateMatching } from './shared';

const STEPS = [
  { icon: Search, title: 'Tell us your plan', text: 'Destination, dates, budget and what you love doing.' },
  {
    icon: Sparkles,
    title: 'We find your best fit',
    text: 'A weighted score across place, dates, interests, budget and style.',
  },
  { icon: Handshake, title: 'Both of you decide', text: 'Each traveller accepts or declines independently.' },
  {
    icon: ShieldCheck,
    title: 'Chat unlocks on a mutual yes',
    text: 'Never before. Either of you can unmatch, block or report.',
  },
];

function Candidates({ requestId }: { requestId: string }) {
  const query = useQuery({
    queryKey: qk.candidates(requestId),
    queryFn: () => api.get<CandidateDTO[]>(`/matching/requests/${requestId}/candidates`),
  });
  if (query.isLoading)
    return (
      <div className="flex justify-center py-6">
        <Spinner label="Finding compatible travellers" />
      </div>
    );
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} className="py-8" />;
  if (!query.data?.length)
    return (
      <p className="py-4 text-sm leading-6 text-ink-600">
        Nobody else compatible is searching right now. We keep checking, and you will get a notification the moment we
        find someone.
      </p>
    );
  return (
    <>
      <p className="mb-4 text-sm leading-6 text-ink-600">
        A preview of other compatible travellers, best fit first. You cannot message them from here: we propose the
        single best available match automatically, and both of you must accept before chat opens.
      </p>
      <ul className="stagger grid gap-4 md:grid-cols-2">
        {query.data.map((c) => (
          <li key={c.requestId} className="rounded-2xl border border-ink-900/8 bg-sand-50 p-4">
            <div className="flex items-center gap-3">
              <Avatar user={c.traveller} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink-950">{c.traveller.name}</p>
                <p className="truncate text-xs text-ink-500">
                  {[c.traveller.age ? `${c.traveller.age} yrs` : null, c.traveller.city].filter(Boolean).join(' · ') ||
                    'Traveller'}
                </p>
              </div>
              <ScoreRing score={c.compatibility.score} size="sm" />
            </div>
            <div className="mt-3">
              <RequestFacts r={c} compact />
            </div>
            <Explanations items={c.compatibility.explanations.slice(0, 3)} className="mt-3" />
          </li>
        ))}
      </ul>
    </>
  );
}

function RequestCard({ request, onCancel }: { request: MatchRequestDTO; onCancel: () => void }) {
  const [open, setOpen] = useState(false);
  const active = request.status === 'SEARCHING' || request.status === 'PROPOSED';
  const left = timeLeft(request.expiresAt);
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge tone={REQUEST_TONE[request.status]}>{MATCH_REQUEST_STATUS_LABELS[request.status]}</Badge>
            {active && left && (
              <span className="flex items-center gap-1 text-xs text-ink-500">
                <Clock className="size-3.5" aria-hidden />
                Searching until {formatDate(request.expiresAt)}
              </span>
            )}
            {!request.discoverable && active && <Badge>Hidden from previews</Badge>}
          </div>
          <RequestFacts r={request} />
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col sm:items-stretch">
          {request.activeMatchId && (
            <ButtonLink to={`/matches/${request.activeMatchId}`} size="sm">
              {request.status === 'MATCHED' ? 'View match' : 'Review proposal'}
            </ButtonLink>
          )}
          <ButtonLink to={`/trips/${request.tripId}`} size="sm" variant="outline">
            Open trip
          </ButtonLink>
          {(active || request.status === 'MATCHED') && (
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Cancel request
            </Button>
          )}
        </div>
      </div>
      {active && (
        <div className="mt-5 border-t border-ink-900/8 pt-4">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-3 rounded-lg text-left text-sm font-semibold text-ink-800 hover:text-brand-700"
          >
            <span className="flex items-center gap-2">
              <Users className="size-4" aria-hidden />
              Compatible travellers
            </span>
            <ChevronDown className={cn('size-4 transition', open && 'rotate-180')} aria-hidden />
          </button>
          {open && (
            <div className="mt-4">
              <Candidates requestId={request.id} />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export default function UnknownDuoPage() {
  useTitle('Unknown Duo');
  const me = useMe();
  const toast = useToast();
  const invalidate = useInvalidateMatching();
  const [cancelling, setCancelling] = useState<MatchRequestDTO | null>(null);
  const query = useQuery({
    queryKey: qk.requests,
    queryFn: () => api.get<MatchRequestDTO[]>('/matching/requests'),
    enabled: me.emailVerified,
  });
  const cancel = useMutation({
    mutationFn: (id: string) => api.delete(`/matching/requests/${id}`),
    onSuccess: (res) => {
      toast.success(res.message);
      setCancelling(null);
      invalidate();
    },
    onError: (err) => {
      toast.error(err);
      setCancelling(null);
      invalidate();
    },
  });
  const requests = query.data ?? [];
  const open = requests.filter((r) => ['SEARCHING', 'PROPOSED', 'MATCHED'].includes(r.status));
  const closed = requests.filter((r) => !['SEARCHING', 'PROPOSED', 'MATCHED'].includes(r.status));

  return (
    <>
      <PageHeader
        title="Unknown Duo"
        subtitle="Get matched with one compatible stranger heading to the same place at the same time."
        actions={
          me.emailVerified ? (
            <ButtonLink to="/unknown-duo/create" leftIcon={<Sparkles className="size-4" aria-hidden />}>
              New request
            </ButtonLink>
          ) : undefined
        }
      />

      <ol className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((step, i) => (
          <li key={step.title} className="rounded-2xl border border-ink-900/8 bg-white p-4 shadow-card">
            <span className="mb-3 inline-flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white">
              <step.icon className="size-5" aria-hidden />
            </span>
            <p className="text-sm font-semibold text-ink-950">
              {i + 1}. {step.title}
            </p>
            <p className="mt-1 text-sm leading-5 text-ink-600">{step.text}</p>
          </li>
        ))}
      </ol>

      {!me.emailVerified ? (
        <VerifyRequired feature="Unknown Duo" />
      ) : query.isLoading ? (
        <ListSkeleton rows={2} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : requests.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="Start your first Unknown Duo request"
          description="It takes a minute. We will look for the most compatible traveller and notify you both — nothing is shared beyond what you approve, and chat stays locked until you both accept."
          action={<ButtonLink to="/unknown-duo/create">Create a request</ButtonLink>}
        />
      ) : (
        <>
          <h2 className="mb-4 text-xl font-semibold">Your active requests</h2>
          {open.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-ink-200 bg-white/60 px-5 py-6 text-sm text-ink-600">
              You have no active requests.{' '}
              <Link to="/unknown-duo/create" className="font-semibold text-brand-700 underline">
                Create one
              </Link>
            </p>
          ) : (
            <ul className="space-y-4">
              {open.map((r) => (
                <li key={r.id}>
                  <RequestCard request={r} onCancel={() => setCancelling(r)} />
                </li>
              ))}
            </ul>
          )}
          {closed.length > 0 && (
            <>
              <h2 className="mt-10 mb-4 text-xl font-semibold">Past requests</h2>
              <ul className="space-y-4 opacity-80">
                {closed.map((r) => (
                  <li key={r.id}>
                    <RequestCard request={r} onCancel={() => setCancelling(r)} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        onConfirm={() => cancelling && cancel.mutate(cancelling.id)}
        loading={cancel.isPending}
        title="Cancel this request?"
        description={
          cancelling?.status === 'MATCHED'
            ? 'This also ends your current match: the chat closes for both of you and the shared trip is cancelled.'
            : cancelling?.activeMatchId
              ? 'The open proposal linked to this request will be withdrawn for both travellers.'
              : 'We will stop looking for a partner for this trip. Your trip itself is kept.'
        }
        confirmLabel="Cancel request"
        cancelLabel="Keep it"
      />
    </>
  );
}
