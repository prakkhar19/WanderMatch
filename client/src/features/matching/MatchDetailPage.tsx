import { useMutation, useQuery } from '@tanstack/react-query';
import { Ban, CheckCircle2, Clock, Flag, Lock, Map, MessageCircle, ShieldCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { MATCH_STATUS_LABELS, type MatchDTO } from '@wandermatch/shared';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  ConfirmDialog,
  ErrorState,
  Notice,
  PageHeader,
  PageSkeleton,
  useToast,
} from '@/components/common';
import { useMe } from '@/features/auth/AuthContext';
import { ReportDialog } from '@/features/safety/ReportDialog';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { formatDateTime, timeLeft } from '@/lib/format';
import { qk } from '@/lib/queryClient';
import { CompatibilityBreakdown, ScoreRing } from './CompatibilityBreakdown';
import {
  DecisionActions,
  MATCH_TONE,
  RequestFacts,
  VerifyRequired,
  canDecide,
  isOpenProposal,
  useInvalidateMatching,
} from './shared';

type Action = 'unmatch' | 'complete' | 'block' | null;

export default function MatchDetailPage() {
  const { matchId = '' } = useParams();
  const me = useMe();
  const toast = useToast();
  const invalidate = useInvalidateMatching();
  const [action, setAction] = useState<Action>(null);
  const [report, setReport] = useState(false);
  const query = useQuery({
    queryKey: qk.match(matchId),
    queryFn: () => api.get<MatchDTO>(`/matches/${matchId}`),
    enabled: me.emailVerified,
  });
  const match = query.data;
  useTitle(match ? `Match with ${match.partner.name}` : 'Match');

  const run = useMutation({
    mutationFn: (kind: Exclude<Action, null>) =>
      kind === 'block' ? api.post(`/users/${match!.partner.id}/block`) : api.post(`/matches/${matchId}/${kind}`),
    onSuccess: (res) => {
      toast.success(res.message);
      setAction(null);
      invalidate(matchId);
    },
    onError: (err) => {
      toast.error(err);
      setAction(null);
      invalidate(matchId);
    },
  });

  if (!me.emailVerified) return <VerifyRequired feature="matches" />;
  if (query.isLoading) return <PageSkeleton />;
  if (query.isError || !match) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  const open = isOpenProposal(match);
  const left = timeLeft(match.expiresAt);
  const mutual = match.status === 'MUTUALLY_ACCEPTED';
  const dialogs: Record<Exclude<Action, null>, { title: string; description: string; confirm: string }> = {
    unmatch: {
      title: `Unmatch from ${match.partner.name}?`,
      description:
        'The chat closes for both of you straight away and your shared trip is cancelled. This cannot be undone.',
      confirm: 'Unmatch',
    },
    complete: {
      title: 'Mark this trip as completed?',
      description: 'The match moves to your history. The conversation stays readable but no new messages can be sent.',
      confirm: 'Mark completed',
    },
    block: {
      title: `Block ${match.partner.name}?`,
      description:
        'This match ends immediately, they can no longer message you, and you will never be matched again. They are not told that you blocked them.',
      confirm: 'Block traveller',
    },
  };

  return (
    <>
      <PageHeader
        back={{ to: '/matches', label: 'All matches' }}
        title={`${match.partner.name} · ${match.partnerRequest.destination}`}
        eyebrow={<Badge tone={MATCH_TONE[match.status]}>{MATCH_STATUS_LABELS[match.status]}</Badge>}
        subtitle={
          mutual
            ? 'You both accepted. Chat and your shared trip are unlocked.'
            : open
              ? 'Review the match and decide. Your decision is independent — nothing is unlocked unless you both accept.'
              : 'This match is closed.'
        }
      />

      {/* Decision / state banner */}
      <Card className="mb-6 p-5 sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            {canDecide(match) && (
              <>
                <p className="text-lg font-semibold text-ink-950">
                  {match.partnerDecision === 'ACCEPTED'
                    ? `${match.partner.name} has accepted. Your turn.`
                    : 'Would you like to travel together?'}
                </p>
                <p className="flex items-center gap-1.5 text-sm text-ink-600">
                  <Clock className="size-4" aria-hidden />
                  This proposal expires in {left}
                </p>
              </>
            )}
            {open && match.myDecision === 'ACCEPTED' && (
              <>
                <p className="text-lg font-semibold text-ink-950">You accepted — waiting for {match.partner.name}</p>
                <p className="flex items-center gap-1.5 text-sm text-ink-600">
                  <Clock className="size-4" aria-hidden />
                  {left ? `They have ${left} left to respond` : 'This proposal is about to expire'}
                </p>
              </>
            )}
            {open && !left && match.myDecision === 'PENDING' && (
              <p className="text-lg font-semibold text-ink-950">This proposal has run out of time</p>
            )}
            {mutual && (
              <p className="flex items-center gap-2 text-lg font-semibold text-ink-950">
                <CheckCircle2 className="size-5 text-emerald-600" aria-hidden />
                It is a mutual match
              </p>
            )}
            {!open && !mutual && (
              <p className="text-lg font-semibold text-ink-950">
                {match.status === 'REJECTED' && 'This proposal was declined'}
                {match.status === 'EXPIRED' && 'This proposal expired before you both answered'}
                {match.status === 'CANCELLED' && 'This match has ended'}
                {match.status === 'COMPLETED' && 'Trip completed'}
              </p>
            )}
            {!match.chatUnlocked && open && (
              <p className="flex items-center gap-1.5 text-sm text-ink-600">
                <Lock className="size-4" aria-hidden />
                Chat unlocks only after you both accept
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2.5">
            <DecisionActions match={match} />
            {match.chatUnlocked && (
              <ButtonLink to={`/chat/${match.id}`} leftIcon={<MessageCircle className="size-4" aria-hidden />}>
                Open chat
              </ButtonLink>
            )}
            {match.status === 'COMPLETED' && (
              <ButtonLink
                to={`/chat/${match.id}`}
                variant="outline"
                leftIcon={<MessageCircle className="size-4" aria-hidden />}
              >
                View conversation
              </ButtonLink>
            )}
            {match.sharedTripId && (
              <ButtonLink
                to={`/trips/${match.sharedTripId}`}
                variant="outline"
                leftIcon={<Map className="size-4" aria-hidden />}
              >
                Open shared trip
              </ButtonLink>
            )}
          </div>
        </div>
      </Card>

      <div className="stagger grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <Avatar user={match.partner} size="lg" />
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-semibold">{match.partner.name}</h2>
                <p className="mt-0.5 text-sm text-ink-600">
                  {[match.partner.age ? `${match.partner.age} years` : null, match.partner.city, match.partner.country]
                    .filter(Boolean)
                    .join(' · ') || 'Traveller'}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {match.partner.emailVerified && (
                    <Badge tone="success" icon={ShieldCheck}>
                      Email verified
                    </Badge>
                  )}
                  {(match.partner.languages ?? []).slice(0, 4).map((l) => (
                    <Badge key={l}>{l}</Badge>
                  ))}
                </div>
              </div>
            </div>
            {match.partner.bio && <p className="mt-4 text-sm leading-6 text-ink-700">{match.partner.bio}</p>}
            {mutual ? (
              <Link
                to={`/profile/${match.partner.id}`}
                className="mt-4 inline-block text-sm font-semibold text-brand-700 underline underline-offset-2"
              >
                View full profile
              </Link>
            ) : (
              <p className="mt-4 text-xs leading-5 text-ink-500">
                Only a first name and the details this traveller chose to share are shown before you both accept.
                Contact details are never shared by WanderMatch.
              </p>
            )}
          </Card>

          <div className="stagger grid gap-6 sm:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-bold tracking-wide text-ink-500 uppercase">Your trip</h2>
              <RequestFacts r={match.myRequest} />
            </Card>
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-bold tracking-wide text-ink-500 uppercase">
                {match.partner.name}’s trip
              </h2>
              <RequestFacts r={match.partnerRequest} />
            </Card>
          </div>

          <Notice tone="brand" icon={ShieldCheck} title="Stay safe">
            Meet first in a public place, keep your own bookings and money separate, and tell someone you trust about
            your plans. WanderMatch cannot verify anyone’s identity.{' '}
            <Link to="/safety" className="font-semibold underline">
              Safety guidance
            </Link>
          </Notice>
        </div>

        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-5">
              <ScoreRing score={match.compatibility.score} size="lg" />
              <div>
                <h2 className="text-xl font-semibold">Compatibility</h2>
                <p className="mt-1 text-sm leading-5 text-ink-600">
                  {match.compatibility.overlapDays} shared day{match.compatibility.overlapDays === 1 ? '' : 's'} ·{' '}
                  {match.compatibility.sharedInterests.length} shared interest
                  {match.compatibility.sharedInterests.length === 1 ? '' : 's'}
                </p>
              </div>
            </div>
            <CompatibilityBreakdown compatibility={match.compatibility} />
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="mb-4 text-lg font-semibold">Timeline</h2>
            <ol className="space-y-4 border-l-2 border-ink-900/8 pl-5">
              {match.history.map((h, i) => (
                <li key={`${h.at}-${i}`} className="relative">
                  <span
                    className="absolute top-1.5 -left-[27px] size-3 rounded-full border-2 border-white bg-brand-500"
                    aria-hidden
                  />
                  <p className="text-sm font-semibold text-ink-900">{MATCH_STATUS_LABELS[h.status]}</p>
                  <p className="text-xs text-ink-500">
                    {h.note ? `${h.note} · ` : ''}
                    {formatDateTime(h.at, me.settings.timezone)}
                  </p>
                </li>
              ))}
            </ol>
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="mb-3 text-lg font-semibold">Manage</h2>
            <div className="flex flex-wrap gap-2.5">
              {mutual && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<CheckCircle2 className="size-4" aria-hidden />}
                    onClick={() => setAction('complete')}
                  >
                    Mark completed
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<UserX className="size-4" aria-hidden />}
                    onClick={() => setAction('unmatch')}
                  >
                    Unmatch
                  </Button>
                </>
              )}
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Ban className="size-4" aria-hidden />}
                onClick={() => setAction('block')}
              >
                Block
              </Button>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Flag className="size-4" aria-hidden />}
                onClick={() => setReport(true)}
              >
                Report
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {action && (
        <ConfirmDialog
          open
          onClose={() => setAction(null)}
          onConfirm={() => run.mutate(action)}
          loading={run.isPending}
          title={dialogs[action].title}
          description={dialogs[action].description}
          confirmLabel={dialogs[action].confirm}
          variant={action === 'complete' ? 'primary' : 'danger'}
        />
      )}
      <ReportDialog open={report} onClose={() => setReport(false)} targetType="MATCH" targetId={match.id} />
    </>
  );
}
