import { CalendarDays, MapPin, Users } from 'lucide-react';
import { Link } from 'react-router';
import { TRIP_STATUS_LABELS, TRIP_TYPE_LABELS, type TripDTO } from '@wandermatch/shared';
import { Avatar, Badge, Card, SafeImage } from '@/components/common';
import { SaveButton } from '@/features/explore/SaveButton';
import { formatDateRange, money, plural } from '@/lib/format';
import { sized } from '@/lib/images';
import { STATUS_TONE, TYPE_TONE } from './tripMeta';

export function TripCard({ trip }: { trip: TripDTO }) {
  const isMember = trip.myMembershipStatus === 'ACTIVE';
  return (
    <Card interactive className="group relative flex h-full flex-col overflow-hidden">
      <Link to={`/trips/${trip.id}`} className="flex h-full flex-col rounded-[var(--radius-card)]">
        <div className="zoom-img relative overflow-hidden">
          <SafeImage
            src={sized(trip.imageUrl, 640)}
            alt={`${trip.destination}, ${trip.country}`}
            label={trip.destination}
            className="h-44 w-full rounded-t-[var(--radius-card)]"
          />
          <div className="absolute top-4 left-4 flex flex-wrap gap-1.5 [&>span]:bg-white/95 [&>span]:text-ink-900 [&>span]:shadow-sm">
            <Badge tone={TYPE_TONE[trip.type]}>{TRIP_TYPE_LABELS[trip.type]}</Badge>
            {(isMember || trip.status !== 'OPEN') && (
              <Badge tone={STATUS_TONE[trip.status]}>{TRIP_STATUS_LABELS[trip.status]}</Badge>
            )}
          </div>
        </div>
        <div className="flex flex-1 flex-col p-5">
          <h3 className="line-clamp-2 font-display text-[1.35rem] leading-tight font-bold">{trip.title}</h3>
          <dl className="font-data mt-3.5 space-y-1.5 text-[13px] text-ink-700">
            <div className="flex items-center gap-2">
              <MapPin className="size-4 shrink-0 text-ink-500" aria-hidden />
              <dt className="sr-only">Destination</dt>
              <dd className="truncate">
                {trip.destination}, {trip.country}
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <CalendarDays className="size-4 shrink-0 text-ink-500" aria-hidden />
              <dt className="sr-only">Dates</dt>
              <dd>
                {formatDateRange(trip.startDate, trip.endDate)} · {plural(trip.days, 'day')}
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <Users className="size-4 shrink-0 text-ink-500" aria-hidden />
              <dt className="sr-only">Travellers</dt>
              <dd>
                {trip.memberCount} of {trip.maxTravelers} {trip.maxTravelers === 1 ? 'traveller' : 'travellers'}
              </dd>
            </div>
          </dl>
          <div className="mt-auto pt-4">
            <div className="flex items-center justify-between gap-3 border-t border-ink-900/8 pt-3.5">
              <span className="flex min-w-0 items-center gap-2 text-sm text-ink-600">
                <Avatar user={trip.creator} size="xs" />
                <span className="truncate">{trip.creator.name}</span>
              </span>
              {trip.budgetMinor != null && (
                <span className="font-data shrink-0 text-sm font-semibold text-ink-950">
                  {money(trip.budgetMinor, trip.currency)}
                  <span className="font-normal text-ink-500"> / person</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </Link>
      {trip.saved !== undefined && (!isMember || trip.saved) && (
        <div className="absolute top-3 right-3">
          <SaveButton kind="TRIP" id={trip.id} saved={trip.saved} name={trip.title} />
        </div>
      )}
    </Card>
  );
}
