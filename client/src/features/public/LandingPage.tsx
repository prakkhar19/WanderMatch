import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarRange,
  Check,
  Compass,
  HeartHandshake,
  Lock,
  Map,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router';
import type { DestinationDTO } from '@wandermatch/shared';
import { Badge, ButtonLink, CardGridSkeleton, EmptyState, ErrorState, SafeImage } from '@/components/common';
import { useAuth } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { IMAGES, sized } from '@/lib/images';
import { qk } from '@/lib/queryClient';

const FACTORS = [
  { label: 'Destination', weight: 30, note: 'Same place, or nearby in the same region' },
  { label: 'Dates', weight: 25, note: 'Real overlapping days, not just “around then”' },
  { label: 'Shared interests', weight: 25, note: 'How much of what you love overlaps' },
  { label: 'Budget', weight: 15, note: 'Budget ranges that sit comfortably together' },
  { label: 'Travel style', weight: 5, note: 'Backpacker, slow explorer, road-tripper…' },
];

const STEPS = [
  {
    icon: Map,
    title: 'Describe your trip',
    text: 'Where, when, your budget range, your interests and how you like to travel.',
  },
  {
    icon: Sparkles,
    title: 'We find a compatible traveller',
    text: 'Our engine scores every eligible request and proposes the strongest fit — with the reasons spelled out.',
  },
  {
    icon: HeartHandshake,
    title: 'You both decide, independently',
    text: 'Each of you accepts or declines in private. Nothing happens unless both say yes.',
  },
  {
    icon: MessageCircle,
    title: 'Chat unlocks, planning begins',
    text: 'Only after mutual acceptance can you message, build an itinerary and split costs together.',
  },
];

function ExampleMatchCard() {
  return (
    <div
      className="w-full max-w-sm animate-rise rounded-3xl border border-white/20 bg-white/95 p-5 text-ink-800 shadow-lift backdrop-blur"
      aria-label="Illustration of an Unknown Duo match proposal"
    >
      <div className="flex items-center justify-between">
        <Badge tone="coral" icon={Sparkles}>
          Unknown Duo
        </Badge>
        <span className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">Illustration</span>
      </div>
      <div className="mt-4 flex items-end justify-between">
        <div>
          <p className="text-sm text-ink-600">Compatibility</p>
          <p className="font-display text-5xl font-semibold text-brand-700">86%</p>
        </div>
        <div className="text-right text-sm">
          <p className="flex items-center justify-end gap-1 font-semibold text-ink-900">
            <MapPin className="size-4 text-coral-600" aria-hidden /> Manali, India
          </p>
          <p className="text-ink-600">6 shared days</p>
        </div>
      </div>
      <ul className="mt-4 space-y-2 text-sm">
        {[
          'Same destination',
          'Dates overlap by 6 days',
          '3 shared interests: Trekking, Food, Mountains',
          'Similar budget',
        ].map((t) => (
          <li key={t} className="flex items-start gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
      <div className="mt-5 flex items-center gap-2 rounded-2xl bg-ink-50 px-3.5 py-2.5 text-xs font-medium text-ink-600">
        <Lock className="size-4 shrink-0" aria-hidden />
        Chat stays locked until you both accept.
      </div>
    </div>
  );
}

function PopularDestinations() {
  const query = useQuery({
    queryKey: qk.destinations({ popular: true, limit: 6 }),
    queryFn: () => api.getPage<DestinationDTO>('/destinations', { popular: 'true', limit: 6 }),
  });
  if (query.isLoading) return <CardGridSkeleton count={6} />;
  if (query.isError)
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} title="Destinations did not load" />;
  const items = query.data?.items ?? [];
  if (!items.length)
    return (
      <EmptyState
        icon={Compass}
        title="Destinations are on their way"
        description="Our curated destination guide is not available right now."
        action={<ButtonLink to="/explore">Open Explore</ButtonLink>}
      />
    );
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((d) => (
        <li key={d.id}>
          <Link
            to={`/destinations/${d.id}`}
            className="group block overflow-hidden rounded-[var(--radius-card)] border border-ink-100 bg-white shadow-card transition duration-200 hover:-translate-y-1 hover:shadow-lift"
          >
            <SafeImage
              src={sized(d.imageUrl, 640)}
              alt={d.imageAlt}
              label={d.name}
              className="h-48"
              imgClassName="transition duration-500 group-hover:scale-105"
            />
            <div className="p-5">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-lg font-semibold">{d.name}</h3>
                <span className="shrink-0 text-sm text-ink-500">{d.country}</span>
              </div>
              <p className="mt-1 line-clamp-2 text-sm leading-6 text-ink-600">{d.tagline}</p>
              <p className="mt-3 text-xs text-ink-500">
                From about{' '}
                <span className="font-semibold text-ink-800">
                  {money(d.estimatedDailyBudget.budget, d.budgetCurrency)}
                </span>{' '}
                a day · estimate
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function LandingPage() {
  useTitle('Plan solo. Explore together');
  const { user } = useAuth();
  const startTo = user ? '/dashboard' : '/register';
  const duoTo = user ? '/unknown-duo' : '/register';

  return (
    <>
      {/* Hero */}
      <section className="relative isolate overflow-hidden bg-ink-950">
        <SafeImage
          src={IMAGES.hero.src}
          alt={IMAGES.hero.alt}
          loading="eager"
          fetchPriority="high"
          className="absolute inset-0 -z-20 size-full"
        />
        <div
          className="absolute inset-0 -z-10 bg-gradient-to-r from-ink-950/90 via-ink-950/65 to-ink-950/25"
          aria-hidden
        />
        <div className="container-page grid items-center gap-12 py-20 sm:py-28 lg:grid-cols-[1.25fr_1fr] lg:py-36">
          <div className="animate-rise">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur">
              <Sparkles className="size-4 text-coral-300" aria-hidden />
              Travel planning with a matchmaking twist
            </span>
            <h1 className="mt-6 font-display text-5xl leading-[1.05] font-semibold text-white sm:text-6xl lg:text-7xl">
              Plan Solo.
              <br />
              Explore Together.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-ink-100 sm:text-xl">
              Discover your next travel buddy. Organise trips on your own, with friends, or let Unknown Duo introduce
              you to one compatible stranger heading the same way.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <ButtonLink to={startTo} size="lg" variant="coral">
                {user ? 'Open your dashboard' : 'Start planning free'}
                <ArrowRight className="size-5" aria-hidden />
              </ButtonLink>
              <ButtonLink to="/explore" size="lg" variant="white">
                Explore destinations
              </ButtonLink>
            </div>
            <p className="mt-6 flex items-center gap-2 text-sm text-ink-200">
              <ShieldCheck className="size-4 text-brand-300" aria-hidden />
              For travellers aged 18+. Strangers can only message after both accept.
            </p>
          </div>
          <div className="hidden justify-end lg:flex">
            <ExampleMatchCard />
          </div>
        </div>
      </section>

      {/* Three experiences */}
      <section className="container-page py-20" aria-labelledby="ways-heading">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold tracking-widest text-brand-700 uppercase">Three ways to travel</p>
          <h2 id="ways-heading" className="mt-3 font-display text-4xl font-semibold">
            One planner for every kind of trip
          </h2>
        </div>
        <div className="mt-12 grid items-stretch gap-6 lg:grid-cols-3">
          <article className="flex flex-col rounded-[var(--radius-card)] border border-ink-100 bg-white p-7 shadow-card">
            <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
              <UserRound className="size-6" aria-hidden />
            </span>
            <h3 className="mt-5 text-xl font-semibold">Solo trips</h3>
            <p className="mt-2 flex-1 leading-7 text-ink-600">
              Your trip, your pace. Keep dates, budget, a day-by-day itinerary and your spending in one private place.
            </p>
            <ul className="mt-5 space-y-2 text-sm text-ink-700">
              <li className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                Day-by-day itinerary planner
              </li>
              <li className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                Private by default
              </li>
            </ul>
          </article>

          <article className="relative flex flex-col overflow-hidden rounded-[var(--radius-card)] bg-ink-950 p-7 text-white shadow-lift lg:-my-4 lg:py-11">
            <div className="absolute -top-16 -right-16 size-56 rounded-full bg-brand-500/25 blur-3xl" aria-hidden />
            <div className="absolute -bottom-20 -left-10 size-56 rounded-full bg-coral-500/20 blur-3xl" aria-hidden />
            <div className="relative flex flex-1 flex-col">
              <div className="flex items-center justify-between">
                <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-coral-500 text-white">
                  <Sparkles className="size-6" aria-hidden />
                </span>
                <Badge tone="coral">Signature feature</Badge>
              </div>
              <h3 className="mt-5 font-display text-3xl font-semibold text-white">Unknown Duo</h3>
              <p className="mt-2 flex-1 leading-7 text-ink-200">
                Get matched with one stranger whose destination, dates, budget, interests and travel style genuinely fit
                yours — and see exactly why.
              </p>
              <ul className="mt-5 space-y-2 text-sm text-ink-100">
                <li className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-brand-300" aria-hidden />
                  Explainable compatibility score
                </li>
                <li className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-brand-300" aria-hidden />
                  Mutual consent before any chat
                </li>
                <li className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-brand-300" aria-hidden />
                  Unmatch, block or report at any time
                </li>
              </ul>
              <ButtonLink to={duoTo} variant="coral" className="mt-7 self-start">
                Find my travel partner
                <ArrowRight className="size-4" aria-hidden />
              </ButtonLink>
            </div>
          </article>

          <article className="flex flex-col rounded-[var(--radius-card)] border border-ink-100 bg-white p-7 shadow-card">
            <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
              <Users className="size-6" aria-hidden />
            </span>
            <h3 className="mt-5 text-xl font-semibold">Group trips</h3>
            <p className="mt-2 flex-1 leading-7 text-ink-600">
              Invite friends, plan the itinerary together and keep track of who paid for what — without the spreadsheet.
            </p>
            <ul className="mt-5 space-y-2 text-sm text-ink-700">
              <li className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                Shared itinerary with change history
              </li>
              <li className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                Expense splitting and balances
              </li>
            </ul>
          </article>
        </div>
      </section>

      {/* How matching works */}
      <section className="bg-sand-100 py-20" aria-labelledby="matching-heading">
        <div className="container-page grid gap-14 lg:grid-cols-2">
          <div>
            <p className="text-sm font-bold tracking-widest text-coral-700 uppercase">How Unknown Duo works</p>
            <h2 id="matching-heading" className="mt-3 font-display text-4xl font-semibold">
              A match you can actually understand
            </h2>
            <ol className="mt-9 space-y-7">
              {STEPS.map((step, i) => (
                <li key={step.title} className="flex gap-4">
                  <span className="relative inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white text-brand-700 shadow-card">
                    <step.icon className="size-6" aria-hidden />
                    <span className="absolute -top-2 -left-2 inline-flex size-6 items-center justify-center rounded-full bg-ink-900 text-xs font-bold text-white">
                      {i + 1}
                    </span>
                  </span>
                  <div>
                    <h3 className="font-semibold">{step.title}</h3>
                    <p className="mt-1 leading-7 text-ink-600">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="self-center rounded-[var(--radius-card)] border border-ink-100 bg-white p-7 shadow-card sm:p-9">
            <h3 className="text-xl font-semibold">What goes into the score</h3>
            <p className="mt-1.5 text-sm leading-6 text-ink-600">
              Every proposal comes with a 0–100 score built from five weighted factors.
            </p>
            <dl className="mt-7 space-y-5">
              {FACTORS.map((f) => (
                <div key={f.label}>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="font-semibold text-ink-900">{f.label}</dt>
                    <dd className="font-display text-lg font-semibold text-brand-700">{f.weight}%</dd>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-ink-100" aria-hidden>
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand-600 to-brand-400"
                      style={{ width: `${(f.weight / 30) * 100}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-sm text-ink-600">{f.note}</p>
                </div>
              ))}
            </dl>
            <p className="mt-7 flex items-start gap-2.5 rounded-2xl bg-brand-50 px-4 py-3 text-sm leading-6 text-brand-900">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
              Before you both accept, the other traveller sees only your first name, the profile details you chose to
              share and your trip preferences — never your email or contact details.
            </p>
          </div>
        </div>
      </section>

      {/* Destinations */}
      <section className="container-page py-20" aria-labelledby="destinations-heading">
        <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-bold tracking-widest text-brand-700 uppercase">Popular right now</p>
            <h2 id="destinations-heading" className="mt-3 font-display text-4xl font-semibold">
              Where will you go next?
            </h2>
          </div>
          <ButtonLink to="/explore" variant="outline">
            See all destinations
            <ArrowRight className="size-4" aria-hidden />
          </ButtonLink>
        </div>
        <PopularDestinations />
      </section>

      {/* Planning tools */}
      <section className="container-page pb-20" aria-labelledby="tools-heading">
        <div className="grid gap-6 overflow-hidden rounded-[2rem] bg-white shadow-card lg:grid-cols-2">
          <SafeImage src={IMAGES.friends.src} alt={IMAGES.friends.alt} className="h-64 lg:h-full" />
          <div className="p-8 sm:p-11">
            <h2 id="tools-heading" className="font-display text-3xl font-semibold">
              Everything the trip needs, in one place
            </h2>
            <ul className="mt-7 space-y-6">
              <li className="flex gap-4">
                <CalendarRange className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
                <div>
                  <h3 className="font-semibold">Collaborative itinerary</h3>
                  <p className="mt-1 text-sm leading-6 text-ink-600">
                    Plan each day with times, places, notes and estimated costs. Everyone on the trip can contribute.
                  </p>
                </div>
              </li>
              <li className="flex gap-4">
                <Wallet className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
                <div>
                  <h3 className="font-semibold">Fair expense splitting</h3>
                  <p className="mt-1 text-sm leading-6 text-ink-600">
                    Split equally, by custom amounts or by percentage, and see who owes whom. WanderMatch keeps the
                    record — it does not move money.
                  </p>
                </div>
              </li>
              <li className="flex gap-4">
                <MessageCircle className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
                <div>
                  <h3 className="font-semibold">Private real-time chat</h3>
                  <p className="mt-1 text-sm leading-6 text-ink-600">
                    A one-to-one conversation for each mutual match, with read receipts and typing indicators.
                  </p>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Safety */}
      <section className="bg-ink-950 py-20 text-white" aria-labelledby="safety-heading">
        <div className="container-page grid items-center gap-12 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <p className="text-sm font-bold tracking-widest text-brand-300 uppercase">Safety by design</p>
            <h2 id="safety-heading" className="mt-3 font-display text-4xl font-semibold text-white">
              Meeting strangers deserves care
            </h2>
            <p className="mt-4 leading-8 text-ink-200">
              We build consent and control into every step. We also want to be straightforward: WanderMatch cannot
              verify who someone is or guarantee how they will behave. Please read our safety guidance before you travel
              with anyone new.
            </p>
            <ButtonLink to="/safety" variant="white" className="mt-8">
              Read the safety centre
            </ButtonLink>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {[
              {
                icon: HeartHandshake,
                title: 'Mutual consent',
                text: 'No chat until both travellers independently accept.',
              },
              {
                icon: Lock,
                title: 'Private by default',
                text: 'Itineraries and contact details are never shown to strangers.',
              },
              {
                icon: ShieldCheck,
                title: 'Block and report',
                text: 'End a match instantly. Reports are reviewed by moderators.',
              },
              {
                icon: UserRound,
                title: 'Verified email, 18+',
                text: 'Matching and chat require a confirmed email address.',
              },
            ].map((item) => (
              <li key={item.title} className="rounded-3xl bg-white/5 p-6 ring-1 ring-white/10">
                <item.icon className="size-6 text-brand-300" aria-hidden />
                <h3 className="mt-4 font-semibold text-white">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-ink-200">{item.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* CTA */}
      <section className="container-page pt-20" aria-labelledby="cta-heading">
        <div className="relative isolate overflow-hidden rounded-[2rem] bg-brand-700 px-6 py-16 text-center sm:px-12">
          <SafeImage
            src={IMAGES.peaks.src}
            alt=""
            className="absolute inset-0 -z-20 size-full opacity-30 mix-blend-luminosity"
          />
          <div className="absolute inset-0 -z-10 bg-gradient-to-br from-brand-800/90 to-brand-600/70" aria-hidden />
          <h2 id="cta-heading" className="mx-auto max-w-2xl font-display text-4xl font-semibold text-white sm:text-5xl">
            Your next trip is one plan away
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-brand-50">
            Create a free account, set up your traveller profile and start planning in minutes.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink to={startTo} size="lg" variant="white">
              {user ? 'Go to dashboard' : 'Create your account'}
            </ButtonLink>
            <ButtonLink to="/about" size="lg" className="bg-white/10 text-white ring-1 ring-white/30 hover:bg-white/20">
              See how it works
            </ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}
