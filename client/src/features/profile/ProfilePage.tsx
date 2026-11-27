import { BadgeCheck, CalendarDays, Eye, Globe2, Languages, MailWarning, MapPin, Pencil, Settings } from 'lucide-react';
import {
  ACCOMMODATION_LABELS,
  ADVENTURE_LEVEL_LABELS,
  FOOD_PREFERENCE_LABELS,
  INTEREST_LABELS,
  PROFILE_VISIBILITY_LABELS,
  TRAVEL_STYLE_LABELS,
  TRIP_DURATION_LABELS,
} from '@wandermatch/shared';
import { Avatar, Badge, ButtonLink, Card, PageHeader } from '@/components/common';
import { useMe } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { formatDate, money } from '@/lib/format';

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-sm text-ink-600">{label}</dt>
      <dd className="text-right text-sm font-semibold text-ink-900">
        {value || <span className="font-normal text-ink-400">Not set</span>}
      </dd>
    </div>
  );
}

export default function ProfilePage() {
  useTitle('My profile');
  const me = useMe();
  const p = me.profile;
  const location = [p.city, p.country].filter(Boolean).join(', ');
  const budget =
    p.budgetMinMinor == null && p.budgetMaxMinor == null
      ? ''
      : `${money(p.budgetMinMinor, me.settings.currency)} – ${money(p.budgetMaxMinor, me.settings.currency)}`;
  const complete = me.profileCompletion >= 100;

  return (
    <>
      <PageHeader
        title="My profile"
        subtitle="This is what you have shared. Other travellers see it according to your privacy settings."
        actions={
          <>
            <ButtonLink to={`/profile/${me.id}`} variant="outline" leftIcon={<Eye className="size-4" aria-hidden />}>
              Preview public profile
            </ButtonLink>
            <ButtonLink to="/profile/edit" leftIcon={<Pencil className="size-4" aria-hidden />}>
              Edit profile
            </ButtonLink>
          </>
        }
      />

      <div className="stagger grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <Card className="p-6 sm:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <Avatar user={me} size="xl" />
              <div className="min-w-0">
                <h2 className="truncate font-display text-3xl font-bold">{me.name}</h2>
                <p className="mt-0.5 truncate text-sm text-ink-600">{me.email}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {me.emailVerified ? (
                    <Badge tone="success" icon={BadgeCheck}>
                      Email verified
                    </Badge>
                  ) : (
                    <Badge tone="warning" icon={MailWarning}>
                      Email not verified
                    </Badge>
                  )}
                  {p.travelStyle && <Badge tone="brand">{TRAVEL_STYLE_LABELS[p.travelStyle]}</Badge>}
                  {me.role === 'ADMIN' && <Badge tone="dark">Admin</Badge>}
                </div>
              </div>
            </div>
            <p className="mt-6 leading-7 whitespace-pre-line text-ink-700">
              {p.bio || <span className="text-ink-400">You have not written a bio yet.</span>}
            </p>
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-600">
              {location && (
                <li className="flex items-center gap-1.5">
                  <MapPin className="size-4" aria-hidden />
                  {location}
                </li>
              )}
              {p.languages.length > 0 && (
                <li className="flex items-center gap-1.5">
                  <Languages className="size-4" aria-hidden />
                  {p.languages.join(', ')}
                </li>
              )}
              <li className="flex items-center gap-1.5">
                <CalendarDays className="size-4" aria-hidden />
                Member since {formatDate(me.createdAt, { month: 'long', year: 'numeric' })}
              </li>
            </ul>
          </Card>

          <Card className="p-6 sm:p-8">
            <h2 className="text-lg font-semibold">Interests</h2>
            {p.interests.length ? (
              <ul className="mt-4 flex flex-wrap gap-2">
                {p.interests.map((i) => (
                  <li key={i}>
                    <Badge tone="brand" className="px-3 py-1 text-sm">
                      {INTEREST_LABELS[i]}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-ink-500">
                No interests yet — add a few so we can recommend destinations and find better matches.
              </p>
            )}
            {p.preferredDestinations.length > 0 && (
              <>
                <h3 className="mt-7 flex items-center gap-2 text-sm font-semibold text-ink-800">
                  <Globe2 className="size-4" aria-hidden />
                  On my list
                </h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {p.preferredDestinations.map((d) => (
                    <li key={d}>
                      <Badge className="px-3 py-1 text-sm">{d}</Badge>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold">Profile completion</h2>
              <span className="font-display text-2xl font-bold text-brand-700">{me.profileCompletion}%</span>
            </div>
            <div
              className="mt-3 h-2.5 overflow-hidden rounded-full bg-ink-100"
              role="progressbar"
              aria-label="Profile completion"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={me.profileCompletion}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-600 to-brand-400 transition-all"
                style={{ width: `${me.profileCompletion}%` }}
              />
            </div>
            <p className="mt-3 text-sm leading-6 text-ink-600">
              {complete
                ? 'Your profile is complete. Nice work.'
                : 'A fuller profile helps other travellers decide whether to accept a match.'}
            </p>
            {!complete && (
              <ButtonLink to="/profile/edit" variant="outline" size="sm" className="mt-4">
                Complete my profile
              </ButtonLink>
            )}
          </Card>

          <Card className="p-6">
            <h2 className="text-lg font-semibold">Travel preferences</h2>
            <dl className="mt-3 divide-y divide-ink-100">
              <Row label="Travel style" value={p.travelStyle && TRAVEL_STYLE_LABELS[p.travelStyle]} />
              <Row label="Trip length" value={p.tripDuration && TRIP_DURATION_LABELS[p.tripDuration]} />
              <Row label="Accommodation" value={p.accommodation && ACCOMMODATION_LABELS[p.accommodation]} />
              <Row label="Food" value={p.foodPreference && FOOD_PREFERENCE_LABELS[p.foodPreference]} />
              <Row label="Adventure level" value={p.adventureLevel && ADVENTURE_LEVEL_LABELS[p.adventureLevel]} />
              <Row label="Typical budget" value={budget} />
            </dl>
          </Card>

          <Card className="p-6">
            <h2 className="text-lg font-semibold">Privacy</h2>
            <dl className="mt-3 divide-y divide-ink-100">
              <Row label="Full profile visible to" value={PROFILE_VISIBILITY_LABELS[me.privacy.profileVisibility]} />
              <Row label="Show age" value={me.privacy.showAge ? 'Yes' : 'No'} />
              <Row label="Show city" value={me.privacy.showCity ? 'Yes' : 'No'} />
              <Row label="Appear in Unknown Duo previews" value={me.privacy.discoverable ? 'Yes' : 'No'} />
            </dl>
            <ButtonLink
              to="/settings"
              variant="outline"
              size="sm"
              className="mt-4"
              leftIcon={<Settings className="size-4" aria-hidden />}
            >
              Privacy settings
            </ButtonLink>
          </Card>
        </div>
      </div>
    </>
  );
}
