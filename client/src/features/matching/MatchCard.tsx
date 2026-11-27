import { Clock, Lock, MessageCircle } from 'lucide-react';
import { Link } from 'react-router';
import { MATCH_STATUS_LABELS, type MatchDTO } from '@wandermatch/shared';
import { Avatar, Badge, ButtonLink, Card } from '@/components/common';
import { formatDateRange, timeAgo, timeLeft } from '@/lib/format';
import { Explanations, ScoreRing } from './CompatibilityBreakdown';
import { DecisionActions, MATCH_TONE, canDecide, isOpenProposal } from './shared';

/** One proposal or match in a list, with the actions that are valid for its current state. */
export function MatchCard({ match }: { match: MatchDTO }) {
  const open = isOpenProposal(match);
  const left = timeLeft(match.expiresAt);
  const waiting = open && match.myDecision === 'ACCEPTED';
  return (
    <Card className="hover-lift relative overflow-hidden">
      <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-start sm:p-8">
        <div className="flex flex-1 items-start gap-5">
          <Avatar user={match.partner} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={MATCH_TONE[match.status]}>{MATCH_STATUS_LABELS[match.status]}</Badge>
            </div>
            <h3 className="mt-2 font-display text-3xl leading-tight font-bold">
              <Link to={`/matches/${match.id}`} className="transition-colors hover:text-brand-600">
                {match.partner.name}
              </Link>
            </h3>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3">
              <div>
                <dt className="ticket-label">Destination</dt>
                <dd className="mt-0.5 text-[15px] font-semibold text-ink-900">
                  {match.partnerRequest.destination}, {match.partnerRequest.country}
                </dd>
              </div>
              <div>
                <dt className="ticket-label">Their dates</dt>
                <dd className="font-data mt-0.5 text-[15px] font-semibold text-ink-900">
                  {formatDateRange(match.partnerRequest.startDate, match.partnerRequest.endDate)}
                </dd>
              </div>
            </dl>
            <Explanations items={match.compatibility.explanations.slice(0, 3)} className="mt-5" />
          </div>
        </div>
        <ScoreRing score={match.compatibility.score} />
      </div>

      <div className="flex flex-col gap-3 bg-sand-100/70 px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="text-sm text-ink-600">
          {canDecide(match) && (
            <p className="flex items-center gap-1.5">
              <Clock className="size-4" aria-hidden />
              {match.partnerDecision === 'ACCEPTED' ? 'They said yes — ' : ''}Respond within {left}
            </p>
          )}
          {waiting && (
            <p className="flex items-center gap-1.5" data-testid="waiting">
              <Clock className="size-4" aria-hidden />
              You accepted — waiting for the other traveller{left ? ` (${left} left)` : ''}
            </p>
          )}
          {open && !match.chatUnlocked && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-500">
              <Lock className="size-3.5" aria-hidden />
              Chat unlocks only after you both accept
            </p>
          )}
          {!open && !match.chatUnlocked && <p>Closed {timeAgo(match.updatedAt)}</p>}
          {match.chatUnlocked && <p>Matched {timeAgo(match.updatedAt)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <DecisionActions match={match} size="sm" />
          {match.chatUnlocked && (
            <ButtonLink to={`/chat/${match.id}`} size="sm" leftIcon={<MessageCircle className="size-4" aria-hidden />}>
              Open chat{match.unreadCount ? ` (${match.unreadCount})` : ''}
            </ButtonLink>
          )}
          <ButtonLink to={`/matches/${match.id}`} size="sm" variant="ghost">
            View details
          </ButtonLink>
        </div>
      </div>
    </Card>
  );
}
