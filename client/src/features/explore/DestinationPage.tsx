import { useQuery } from '@tanstack/react-query';
import { CalendarRange, Info, Landmark, MapPin, ShieldCheck, Sparkles, Tent, Wallet } from 'lucide-react';
import { useParams } from 'react-router';
import { INTEREST_LABELS, type DestinationDTO, type TripDTO } from '@wandermatch/shared';
import {
  Badge,
  ButtonLink,
  Card,
  CardGridSkeleton,
  EmptyState,
  ErrorState,
  PageHeader,
  PageSkeleton,
  SafeImage,
} from '@/components/common';
import { useAuth } from '@/features/auth/AuthContext';
import { TripCard } from '@/features/trips/TripCard';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { sized } from '@/lib/images';
import { qk } from '@/lib/queryClient';
import { SaveButton } from './SaveButton';

function ListCard({ icon: Icon, title, items }: { icon: typeof Landmark; title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <Card className="p-6">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
        <Icon className="size-5 text-brand-700" aria-hidden />
        {title}
      </h2>
      <ul className="space-y-2 text-sm leading-6 text-ink-700">
        {items.map((item) => (
          <li key={item} className="flex gap-2.5">
            <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-brand-500" aria-hidden />
            {item}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function DestinationPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const query = useQuery({
    queryKey: qk.destination(id),
    queryFn: () => api.get<DestinationDTO>(`/destinations/${encodeURIComponent(id)}`),
  });
  const d = query.data;
  const trips = useQuery({
    queryKey: qk.discover({ destination: d?.id }),
    queryFn: () => api.getPage<TripDTO>(`/destinations/${d!.id}/trips`),
    enabled: Boolean(d),
  });
  useTitle(d ? `${d.name}, ${d.country}` : 'Destination');

  if (query.isLoading) return <PageSkeleton />;
  if (query.isError || !d) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  const prefill = new URLSearchParams({ destinationId: d.id, destination: d.name, country: d.country }).toString();
  const tiers = [
    { label: 'Budget', value: d.estimatedDailyBudget.budget, note: 'Hostels, local food, public transport' },
    { label: 'Mid-range', value: d.estimatedDailyBudget.mid, note: 'Comfortable stays, a few paid activities' },
    { label: 'Premium', value: d.estimatedDailyBudget.premium, note: 'Upscale stays, private transport, guided days' },
  ];

  return (
    <article>
      <PageHeader
        back={{ to: '/explore', label: 'Explore' }}
        title={d.name}
        eyebrow={
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-800">
            <MapPin className="size-4" aria-hidden />
            {d.region === d.name ? d.country : `${d.region}, ${d.country}`}
          </span>
        }
        subtitle={d.tagline}
        actions={
          user ? (
            <>
              <SaveButton kind="DESTINATION" id={d.id} saved={Boolean(d.saved)} name={d.name} variant="button" />
              <ButtonLink to={`/trips/create?${prefill}`} variant="outline">
                Plan a trip here
              </ButtonLink>
              <ButtonLink
                to={`/unknown-duo/create?${prefill}`}
                variant="coral"
                leftIcon={<Sparkles className="size-4" aria-hidden />}
              >
                Find a travel partner
              </ButtonLink>
            </>
          ) : (
            <ButtonLink to="/register">Join to plan a trip here</ButtonLink>
          )
        }
      />

      <figure className="mb-8">
        <SafeImage
          src={sized(d.imageUrl, 1600)}
          alt={d.imageAlt || `${d.name}, ${d.country}`}
          label={d.name}
          loading="eager"
          className="h-56 w-full rounded-[var(--radius-card)] sm:h-80 lg:h-96"
        />
        {d.imageCredit && <figcaption className="mt-2 text-right text-xs text-ink-500">{d.imageCredit}</figcaption>}
      </figure>

      <div className="stagger grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-6">
            <h2 className="mb-2 text-lg font-semibold">About {d.name}</h2>
            <p className="leading-7 text-ink-700">{d.description}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {d.interests.map((i) => (
                <Badge key={i} tone="brand">
                  {INTEREST_LABELS[i]}
                </Badge>
              ))}
            </div>
          </Card>
          <div className="stagger grid gap-6 sm:grid-cols-2">
            <ListCard icon={Landmark} title="Top attractions" items={d.attractions} />
            <ListCard icon={Tent} title="Suggested activities" items={d.activities} />
          </div>
          <ListCard icon={ShieldCheck} title="Safety guidance" items={d.safetyTips} />
        </div>

        <aside className="space-y-6">
          <Card className="p-6">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <CalendarRange className="size-5 text-brand-700" aria-hidden />
              Best time to visit
            </h2>
            <ul className="flex flex-wrap gap-2">
              {d.bestSeasons.map((s) => (
                <li key={s}>
                  <Badge tone="info">{s}</Badge>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="p-6">
            <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold">
              <Wallet className="size-5 text-brand-700" aria-hidden />
              Daily budget
            </h2>
            <p className="mb-4 text-xs font-semibold tracking-wide text-coral-700 uppercase">
              Estimate — not a live price
            </p>
            <ul className="space-y-3">
              {tiers.map((t) => (
                <li
                  key={t.label}
                  className="flex items-start justify-between gap-3 border-b border-ink-900/8 pb-3 last:border-0 last:pb-0"
                >
                  <div>
                    <p className="text-sm font-semibold text-ink-900">{t.label}</p>
                    <p className="text-xs text-ink-500">{t.note}</p>
                  </div>
                  <p className="shrink-0 text-sm font-bold text-ink-950">{money(t.value, d.budgetCurrency)}</p>
                </li>
              ))}
            </ul>
            <p className="mt-4 flex gap-2 text-xs leading-5 text-ink-500">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Rough per-person, per-day planning figures curated by our team. Real costs vary by season and choices, and
              WanderMatch does not sell bookings.
            </p>
          </Card>
        </aside>
      </div>

      <section aria-labelledby="related-trips" className="mt-12">
        <h2 id="related-trips" className="mb-4 font-display text-2xl font-bold">
          Public trips to {d.name}
        </h2>
        {trips.isLoading ? (
          <CardGridSkeleton count={3} />
        ) : trips.isError ? (
          <ErrorState error={trips.error} onRetry={() => void trips.refetch()} />
        ) : trips.data!.items.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title="No public trips here yet"
            description={`Nobody has shared a trip to ${d.name} right now.`}
            action={
              user ? (
                <ButtonLink to={`/trips/create?${prefill}`}>Plan the first one</ButtonLink>
              ) : (
                <ButtonLink to="/register">Join to plan one</ButtonLink>
              )
            }
          />
        ) : (
          <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {trips.data!.items.map((t) => (
              <TripCard key={t.id} trip={t} />
            ))}
          </div>
        )}
      </section>
    </article>
  );
}
