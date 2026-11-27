import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, MailWarning, MapPin, Wallet } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  ACCOMMODATION_LABELS,
  INTEREST_LABELS,
  MATCH_OPEN_STATUSES,
  TRAVEL_STYLE_LABELS,
  type Accommodation,
  type CurrencyCode,
  type Interest,
  type MatchDTO,
  type MatchRequestStatus,
  type MatchStatus,
  type TravelStyle,
} from '@wandermatch/shared';
import { Badge, Button, ConfirmDialog, EmptyState, useToast, type Tone } from '@/components/common';
import { useAuth } from '@/features/auth/AuthContext';
import { API_ORIGIN, api } from '@/lib/api';
import { formatDateRange, money, timeLeft } from '@/lib/format';

export const MATCH_TONE: Record<MatchStatus, Tone> = {
  PENDING_ACCEPTANCE: 'warning',
  PARTIALLY_ACCEPTED: 'info',
  MUTUALLY_ACCEPTED: 'success',
  REJECTED: 'neutral',
  EXPIRED: 'neutral',
  CANCELLED: 'neutral',
  COMPLETED: 'brand',
};
export const REQUEST_TONE: Record<MatchRequestStatus, Tone> = {
  SEARCHING: 'info',
  PROPOSED: 'warning',
  MATCHED: 'success',
  CANCELLED: 'neutral',
  EXPIRED: 'neutral',
  COMPLETED: 'brand',
};

/** True while the viewer can still answer this proposal. */
export function canDecide(match: Pick<MatchDTO, 'status' | 'myDecision' | 'expiresAt'>): boolean {
  return (
    MATCH_OPEN_STATUSES.includes(match.status) && match.myDecision === 'PENDING' && timeLeft(match.expiresAt) !== null
  );
}
export const isOpenProposal = (match: Pick<MatchDTO, 'status'>) => MATCH_OPEN_STATUSES.includes(match.status);

/** Shown instead of matching/chat screens until the email address is verified. */
export function VerifyRequired({ feature }: { feature: string }) {
  const { emailDelivery } = useAuth();
  const toast = useToast();
  const resend = useMutation({
    mutationFn: () => api.post('/auth/resend-verification'),
    onSuccess: (r) => toast.success(r.message),
    onError: (e) => toast.error(e),
  });
  return (
    <EmptyState
      icon={MailWarning}
      title={`Verify your email to use ${feature}`}
      description={
        emailDelivery === 'dev-outbox'
          ? 'Because this feature introduces you to strangers, we need a verified email first. Email is not configured in this environment — your link is in the development mailbox.'
          : 'Because this feature introduces you to strangers, we need a verified email first. Open the link we emailed you, or request a new one.'
      }
      action={
        <>
          <Button loading={resend.isPending} onClick={() => resend.mutate()}>
            Resend verification link
          </Button>
          {emailDelivery === 'dev-outbox' && (
            <a
              className="inline-flex h-11 items-center rounded-full border border-ink-200 bg-white px-5 text-sm font-semibold text-ink-800 hover:bg-ink-50"
              href={`${API_ORIGIN}/api/dev/outbox`}
              target="_blank"
              rel="noreferrer"
            >
              Open development mailbox
            </a>
          )}
        </>
      }
    />
  );
}

/** The approved, privacy-safe facts about one side's trip proposal. */
export function RequestFacts({
  r,
  compact,
}: {
  r: {
    destination: string;
    country: string;
    startDate: string;
    endDate: string;
    budgetMinMinor: number;
    budgetMaxMinor: number;
    currency: CurrencyCode;
    interests: Interest[];
    travelStyle: TravelStyle;
    accommodation: Accommodation;
    note?: string;
  };
  compact?: boolean;
}) {
  return (
    <div className="space-y-3">
      <ul className="space-y-1.5 text-sm text-ink-700">
        <li className="flex items-center gap-2">
          <MapPin className="size-4 shrink-0 text-brand-700" aria-hidden />
          <span>
            <span className="sr-only">Destination: </span>
            {r.destination}, {r.country}
          </span>
        </li>
        <li className="flex items-center gap-2">
          <CalendarDays className="size-4 shrink-0 text-brand-700" aria-hidden />
          <span>
            <span className="sr-only">Dates: </span>
            {formatDateRange(r.startDate, r.endDate)}
          </span>
        </li>
        <li className="flex items-center gap-2">
          <Wallet className="size-4 shrink-0 text-brand-700" aria-hidden />
          <span>
            <span className="sr-only">Budget: </span>
            {money(r.budgetMinMinor, r.currency)} – {money(r.budgetMaxMinor, r.currency)}
          </span>
        </li>
      </ul>
      <div className="flex flex-wrap gap-1.5">
        <Badge tone="brand">{TRAVEL_STYLE_LABELS[r.travelStyle]}</Badge>
        {!compact && r.accommodation !== 'any' && <Badge>{ACCOMMODATION_LABELS[r.accommodation]}</Badge>}
        {r.interests.slice(0, compact ? 4 : 12).map((i) => (
          <Badge key={i}>{INTEREST_LABELS[i]}</Badge>
        ))}
      </div>
      {!compact && r.note && (
        <p className="rounded-xl bg-sand-100 px-3.5 py-2.5 text-sm leading-6 text-ink-700">“{r.note}”</p>
      )}
    </div>
  );
}

/** Refreshes everything a match state change can affect. */
export function useInvalidateMatching() {
  const queryClient = useQueryClient();
  return (matchId?: string) => {
    for (const key of ['matches', 'requests', 'conversations', 'dashboard', 'candidates', 'notifications'])
      void queryClient.invalidateQueries({ queryKey: [key] });
    if (matchId) void queryClient.invalidateQueries({ queryKey: ['match', matchId] });
  };
}

/**
 * Accept / Decline controls. The server alone decides the resulting state;
 * these buttons only send the viewer's own decision.
 */
export function DecisionActions({
  match,
  size = 'md',
  onDecided,
}: {
  match: MatchDTO;
  size?: 'sm' | 'md' | 'lg';
  onDecided?: (next: MatchDTO) => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateMatching();
  const [confirm, setConfirm] = useState(false);
  const decide = useMutation({
    mutationFn: (decision: 'ACCEPT' | 'REJECT') => api.post<MatchDTO>(`/matches/${match.id}/decision`, { decision }),
    onSuccess: (res) => {
      setConfirm(false);
      toast.success(res.message);
      if (res.data) queryClient.setQueryData(['match', match.id], res.data);
      invalidate(match.id);
      if (res.data) onDecided?.(res.data);
    },
    onError: (err) => {
      setConfirm(false);
      toast.error(err);
      invalidate(match.id);
    },
  });
  if (!canDecide(match)) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2.5">
        <Button
          size={size}
          loading={decide.isPending && decide.variables === 'ACCEPT'}
          disabled={decide.isPending}
          onClick={() => decide.mutate('ACCEPT')}
        >
          Accept match
        </Button>
        <Button size={size} variant="outline" disabled={decide.isPending} onClick={() => setConfirm(true)}>
          Decline
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => decide.mutate('REJECT')}
        loading={decide.isPending}
        title="Decline this match?"
        description="The proposal closes for both of you and cannot be reopened. Your request goes back into the pool so we can keep looking."
        confirmLabel="Decline match"
      />
    </>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mt-10">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
