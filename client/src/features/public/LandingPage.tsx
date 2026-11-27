import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  LockOpen,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router';
import type { DestinationDTO } from '@wandermatch/shared';
import {
  ButtonLink,
  CountUp,
  EmptyState,
  ErrorState,
  IconButton,
  Reveal,
  SafeImage,
  Skeleton,
  segment,
  useInView,
  useScrollProgress,
  useScrollY,
} from '@/components/common';
import { useAuth } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { cn, money } from '@/lib/format';
import { IMAGES, sized } from '@/lib/images';
import { qk } from '@/lib/queryClient';

const FACTORS = [
  { label: 'Destination', weight: 30, note: 'Same place, or nearby in the same region' },
  { label: 'Dates', weight: 25, note: 'Real overlapping days, not just “around then”' },
  { label: 'Shared interests', weight: 25, note: 'How much of what you love overlaps' },
  { label: 'Budget', weight: 15, note: 'Ranges that sit comfortably together' },
  { label: 'Travel style', weight: 5, note: 'Backpacker, slow explorer, road-tripper…' },
];

const STEPS = [
  {
    title: 'Describe your trip',
    text: 'Where, when, your budget range, what you love doing and how you like to travel.',
  },
  {
    title: 'We find your strongest fit',
    text: 'Every eligible traveller is scored across five factors. You see the number — and the reasons behind it.',
  },
  {
    title: 'You both decide, privately',
    text: 'Each of you accepts or declines on your own. Nothing moves unless both say yes.',
  },
  {
    title: 'Chat unlocks. Planning begins.',
    text: 'Only after mutual acceptance can you message, build an itinerary and split costs together.',
  },
];

const PLACES = [
  'Manali',
  'Goa',
  'Leh-Ladakh',
  'Bali',
  'Jaipur',
  'Kyoto',
  'Alleppey',
  'Santorini',
  'Spiti Valley',
  'Bangkok',
  'Rishikesh',
  'Tokyo',
];

/* ───────────────────────────────────────────────────────────── Hero ─── */

function Hero({ startTo }: { startTo: string }) {
  const y = useScrollY();
  // The photograph drifts slower than the page and dims as the story takes over.
  const drift = Math.min(y, 900);
  return (
    <section
      data-nav="dark"
      className="relative isolate flex h-[100svh] min-h-[640px] items-end overflow-hidden bg-black"
    >
      <div
        className="absolute inset-0 -z-10"
        style={{ transform: `translate3d(0, ${drift * 0.28}px, 0)`, opacity: Math.max(0.25, 1 - drift / 900) }}
      >
        <SafeImage
          src={sized(IMAGES.hero.src, 2000)}
          srcSet={[800, 1400, 2000].map((w) => `${sized(IMAGES.hero.src, w)} ${w}w`).join(', ')}
          sizes="100vw"
          alt={IMAGES.hero.alt}
          className="size-full"
          imgClassName="animate-kenburns"
          loading="eager"
          fetchPriority="high"
        />
      </div>
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-black/55 via-black/10 to-black" aria-hidden />
      <div
        className="absolute inset-x-0 bottom-0 -z-10 h-2/3 bg-gradient-to-t from-black via-black/60 to-transparent"
        aria-hidden
      />

      <div
        className="container-page pb-20 sm:pb-28"
        style={{ transform: `translate3d(0, ${drift * -0.12}px, 0)`, opacity: Math.max(0, 1 - drift / 520) }}
      >
        <p
          className="glass-dark inline-flex animate-rise items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium text-white"
          style={{ animationDelay: '120ms' }}
        >
          <Sparkles className="size-4 text-[#ffb37a]" aria-hidden />
          Travel planning with a matchmaking twist
        </p>
        <h1 className="mt-6 font-display text-[3.6rem] leading-[0.94] font-bold text-white sm:text-[6rem] lg:text-[8.5rem]">
          <span className="block animate-rise" style={{ animationDelay: '220ms' }}>
            Plan solo.
          </span>
          <span className="block animate-rise" style={{ animationDelay: '360ms' }}>
            Explore <span className="text-gradient">together.</span>
          </span>
        </h1>
        <div
          className="mt-8 flex animate-rise flex-col gap-8 lg:flex-row lg:items-end lg:justify-between"
          style={{ animationDelay: '520ms' }}
        >
          <p className="max-w-xl text-lg leading-8 text-white/75 sm:text-xl">
            Organise trips on your own or with friends — or let{' '}
            <span className="font-semibold text-white">Unknown Duo</span> introduce you to one compatible stranger
            heading the same way.
          </p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink to={startTo} size="lg" variant="white">
              Start planning free
              <ArrowRight className="size-5" aria-hidden />
            </ButtonLink>
            <Link
              to="/explore"
              className="glass-dark inline-flex h-[3.25rem] items-center rounded-full px-8 text-[15px] font-semibold text-white transition-transform duration-300 hover:scale-[1.03]"
            >
              Explore destinations
            </Link>
          </div>
        </div>
      </div>
      <div
        className="absolute inset-x-0 bottom-6 flex justify-center"
        aria-hidden
        style={{ opacity: Math.max(0, 1 - y / 160) }}
      >
        <span className="flex h-9 w-5 justify-center rounded-full border border-white/40 pt-1.5">
          <span className="h-2 w-0.5 animate-bob rounded-full bg-white" />
        </span>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────── Marquee ─── */

function Marquee() {
  const row = [...PLACES, ...PLACES];
  return (
    <div data-nav="dark" className="overflow-hidden bg-black py-10" aria-hidden>
      <div className="flex w-max animate-marquee gap-12 whitespace-nowrap">
        {row.map((place, i) => (
          <span key={i} className="font-display text-5xl font-bold text-white/15 sm:text-7xl">
            {place}
            <span className="text-gradient ml-12">✦</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────────────────────────────── Three experiences ─── */

function Experiences({ duoTo, startTo }: { duoTo: string; startTo: string }) {
  return (
    <section className="container-page py-28 sm:py-36" aria-labelledby="ways-heading">
      <Reveal className="mx-auto max-w-3xl text-center">
        <p className="label-mono">Three ways to travel</p>
        <h2 id="ways-heading" className="mt-4 font-display text-5xl leading-[1.02] font-bold sm:text-7xl">
          One planner. <span className="text-ink-400">Every kind of trip.</span>
        </h2>
      </Reveal>

      <div className="mt-16 grid gap-5 lg:grid-cols-3 lg:grid-rows-2">
        {/* Unknown Duo — the centrepiece tile */}
        <Reveal className="lg:col-span-2 lg:row-span-2">
          <Link
            to={duoTo}
            className="group relative isolate flex h-full min-h-[30rem] flex-col justify-end overflow-hidden rounded-[2.25rem] bg-black p-8 sm:p-12"
          >
            <div className="zoom-img absolute inset-0 -z-10 opacity-60">
              <SafeImage src={sized(IMAGES.hikers.src, 1400)} alt={IMAGES.hikers.alt} className="size-full" />
            </div>
            <div
              className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/40 to-transparent"
              aria-hidden
            />
            <div
              className="bg-sunrise absolute -top-24 -right-24 -z-10 size-80 animate-aurora rounded-full opacity-50 blur-3xl"
              aria-hidden
            />
            <span className="glass-dark inline-flex w-fit items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white">
              <Sparkles className="size-3.5 text-[#ffb37a]" aria-hidden />
              Our signature
            </span>
            <h3 className="mt-5 font-display text-5xl leading-none font-bold text-white sm:text-7xl">
              Unknown <span className="text-gradient">Duo</span>
            </h3>
            <p className="mt-4 max-w-lg text-lg leading-7 text-white/75">
              Two strangers, one destination, overlapping dates. Matched on what actually matters — and introduced only
              when both of you say yes.
            </p>
            <span className="mt-7 inline-flex items-center gap-2 text-[15px] font-semibold text-white">
              Find a travel partner
              <ArrowUpRight
                className="size-5 transition-transform duration-500 group-hover:translate-x-1 group-hover:-translate-y-1"
                aria-hidden
              />
            </span>
          </Link>
        </Reveal>

        {[
          {
            title: 'Solo trips',
            text: 'Your trip, your pace. Dates, budget, itinerary and spending in one private place.',
            image: IMAGES.solo,
          },
          {
            title: 'Group trips',
            text: 'Invite friends, plan each day together and split every cost fairly.',
            image: IMAGES.friends,
          },
        ].map((tile, i) => (
          <Reveal key={tile.title} delay={120 + i * 120}>
            <Link
              to={startTo}
              className="group relative isolate flex h-full min-h-[18rem] flex-col justify-end overflow-hidden rounded-[2.25rem] bg-black p-8"
            >
              <div className="zoom-img absolute inset-0 -z-10 opacity-70">
                <SafeImage src={sized(tile.image.src, 900)} alt={tile.image.alt} className="size-full" />
              </div>
              <div
                className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/20 to-transparent"
                aria-hidden
              />
              <h3 className="font-display text-4xl font-bold text-white">{tile.title}</h3>
              <p className="mt-2 leading-6 text-white/75">{tile.text}</p>
            </Link>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ──────────────────────────────────────────── Pinned scroll story ─── */

/** The match card that comes alive as the visitor scrolls. Clearly an illustration. */
function LivingPass({ progress }: { progress: number }) {
  const score = Math.round(86 * segment(progress, 0.22, 0.46));
  const reasons = ['Same destination', 'Dates overlap by 6 days', '3 shared interests', 'Similar budget'];
  const youIn = progress > 0.56;
  const themIn = progress > 0.7;
  const unlocked = progress > 0.84;
  return (
    <div
      className="relative w-full max-w-sm"
      role="img"
      aria-label="Illustration: a match scoring 86 percent, accepted by both travellers, then chat unlocking"
    >
      <div
        className="bg-sunrise absolute -inset-6 -z-10 rounded-full blur-3xl transition-opacity duration-1000"
        style={{ opacity: unlocked ? 0.55 : 0.18 + score / 500 }}
        aria-hidden
      />
      <div
        className="overflow-hidden rounded-[2rem] bg-white shadow-lift ring-1 ring-black/5"
        style={{ ['--perf-bg' as string]: '#000' }}
      >
        <div className="flex items-center justify-between px-6 pt-6">
          <span className="ticket-label">Unknown Duo · Example</span>
          <span className="ticket-label">Manali, IN</span>
        </div>
        <div className="px-6 pt-3">
          <p className="font-display text-[5.5rem] leading-none font-bold text-ink-900 tabular-nums">
            {score}
            <span className="text-gradient text-5xl">%</span>
          </p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-100">
            <div className="bg-sunrise h-full rounded-full" style={{ width: `${score}%` }} />
          </div>
        </div>
        <ul className="space-y-2 px-6 pt-5 pb-6">
          {reasons.map((reason, i) => {
            const on = progress > 0.3 + i * 0.045;
            return (
              <li
                key={reason}
                className={cn(
                  'flex items-center gap-2.5 text-sm font-medium transition-all duration-700',
                  on ? 'translate-x-0 text-ink-800 opacity-100' : '-translate-x-2 text-ink-400 opacity-0',
                )}
              >
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-emerald-500 text-white">
                  <Check className="size-3" strokeWidth={3} aria-hidden />
                </span>
                {reason}
              </li>
            );
          })}
        </ul>
        <div className="perf grid grid-cols-2 gap-3 px-6 py-5">
          {[
            ['You', youIn],
            ['Them', themIn],
          ].map(([who, yes]) => (
            <div
              key={String(who)}
              className={cn(
                'rounded-2xl px-3 py-2.5 text-center transition-all duration-700',
                yes ? 'bg-emerald-500 text-white' : 'bg-ink-50 text-ink-400',
              )}
            >
              <p className="text-[11px] font-medium opacity-80">{who}</p>
              <p className="text-sm font-bold">{yes ? 'Accepted' : 'Deciding…'}</p>
            </div>
          ))}
        </div>
        <div
          className={cn(
            'flex items-center justify-center gap-2 px-6 py-4 text-sm font-semibold transition-colors duration-700',
            unlocked ? 'bg-sunrise text-white' : 'bg-ink-900 text-white/70',
          )}
        >
          {unlocked ? <LockOpen className="size-4" aria-hidden /> : <Lock className="size-4" aria-hidden />}
          {unlocked ? 'Chat unlocked — say hello' : 'Chat locked until you both accept'}
        </div>
      </div>
      <div
        className={cn(
          'glass absolute -right-3 -bottom-8 flex items-center gap-2 rounded-2xl rounded-br-md px-4 py-3 text-sm font-medium text-ink-900 transition-all duration-700 sm:-right-10',
          unlocked ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-4 scale-90 opacity-0',
        )}
      >
        <MessageCircle className="size-4 text-brand-600" aria-hidden />
        Hi! Café by the bus stand at 10?
      </div>
    </div>
  );
}

function Story() {
  const [ref, progress] = useScrollProgress<HTMLElement>();
  const active = Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length));
  return (
    <section ref={ref} data-nav="dark" className="relative h-[380vh] bg-black" aria-labelledby="matching-heading">
      <div className="sticky top-0 flex h-[100svh] items-center overflow-hidden">
        <div className="container-page grid w-full items-center gap-6 max-lg:pt-20 lg:grid-cols-2 lg:gap-20">
          <div>
            <p className="label-mono !text-white/50">How Unknown Duo works</p>
            <h2
              id="matching-heading"
              className="mt-4 font-display text-4xl leading-[1.02] font-bold text-white sm:text-6xl"
            >
              Consent first. <span className="text-gradient">Always.</span>
            </h2>
            <ol className="mt-5 space-y-1 lg:mt-12">
              {STEPS.map((step, i) => (
                <li
                  key={step.title}
                  className={cn(
                    'flex gap-5 rounded-3xl p-4 transition-all duration-700 sm:p-5',
                    i === active ? 'bg-white/10' : 'opacity-35 max-lg:hidden',
                  )}
                  aria-current={i === active ? 'step' : undefined}
                >
                  <span
                    className={cn(
                      'font-display text-2xl font-bold tabular-nums transition-colors duration-700',
                      i === active ? 'text-gradient' : 'text-white',
                    )}
                  >
                    0{i + 1}
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold text-white sm:text-xl">{step.title}</h3>
                    <p
                      className={cn(
                        'grid text-[15px] leading-6 text-white/65 transition-all duration-700',
                        i === active ? 'mt-1.5 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 max-lg:hidden',
                      )}
                    >
                      <span className="overflow-hidden">{step.text}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="flex justify-center max-lg:-mt-4 max-lg:origin-top max-lg:scale-[0.74]">
            <LivingPass progress={progress} />
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/10" aria-hidden>
          <div className="bg-sunrise h-full" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────── Weighted factors ─── */

function Factors() {
  const [ref, inView] = useInView<HTMLDivElement>({ threshold: 0.25 });
  return (
    <section data-nav="dark" className="bg-black pb-32 text-white" aria-labelledby="factors-heading">
      <div className="container-page">
        <Reveal className="max-w-3xl">
          <p className="label-mono !text-white/50">No black box</p>
          <h2
            id="factors-heading"
            className="mt-4 font-display text-4xl leading-[1.02] font-bold text-white sm:text-6xl"
          >
            Five factors. <span className="text-white/40">One honest score.</span>
          </h2>
        </Reveal>
        <div ref={ref} className="mt-14 grid gap-x-16 gap-y-9 lg:grid-cols-2">
          {FACTORS.map((f, i) => (
            <div key={f.label}>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h3 className="text-xl font-semibold text-white">{f.label}</h3>
                  <p className="mt-1 text-sm text-white/55">{f.note}</p>
                </div>
                <p className="font-display text-5xl leading-none font-bold tabular-nums">
                  <CountUp value={f.weight} suffix="%" />
                </p>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="bg-sunrise h-full rounded-full transition-[width] duration-[1600ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
                  style={{ width: inView ? `${(f.weight / 30) * 100}%` : '0%', transitionDelay: `${i * 120}ms` }}
                />
              </div>
            </div>
          ))}
        </div>
        <Reveal as="p" className="mt-12 max-w-2xl text-sm leading-6 text-white/60">
          Budgets in different currencies are only compared when a reference rate exists; otherwise that factor is left
          out and the rest are re-weighted. Blocked, suspended and unverified accounts are never proposed.
        </Reveal>
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────────── Destinations ─── */

function Destinations() {
  const query = useQuery({
    queryKey: qk.destinations({ popular: true, limit: 10 }),
    queryFn: () => api.getPage<DestinationDTO>('/destinations', { popular: true, limit: 10 }),
  });
  const rail = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) =>
    rail.current?.scrollBy({ left: dir * rail.current.clientWidth * 0.8, behavior: 'smooth' });
  const items = query.data?.items ?? [];

  return (
    <section className="py-28 sm:py-36" aria-labelledby="destinations-heading">
      <div className="container-page flex items-end justify-between gap-6">
        <Reveal>
          <p className="label-mono">Popular right now</p>
          <h2 id="destinations-heading" className="mt-4 font-display text-5xl leading-[1.02] font-bold sm:text-7xl">
            Where to <span className="text-gradient">next?</span>
          </h2>
        </Reveal>
        <div className="hidden shrink-0 gap-2 sm:flex">
          <IconButton label="Scroll destinations left" onClick={() => scroll(-1)} className="size-12 bg-ink-900/6">
            <ChevronLeft className="size-5" aria-hidden />
          </IconButton>
          <IconButton label="Scroll destinations right" onClick={() => scroll(1)} className="size-12 bg-ink-900/6">
            <ChevronRight className="size-5" aria-hidden />
          </IconButton>
        </div>
      </div>

      {query.isLoading ? (
        <div
          className="container-page mt-12 flex gap-5 overflow-hidden"
          role="status"
          aria-label="Loading destinations"
        >
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-[30rem] w-80 shrink-0 rounded-[2.25rem]" />
          ))}
        </div>
      ) : query.isError ? (
        <div className="container-page mt-12">
          <ErrorState error={query.error} onRetry={() => void query.refetch()} title="Destinations did not load" />
        </div>
      ) : items.length === 0 ? (
        <div className="container-page mt-12">
          <EmptyState
            icon={Sparkles}
            title="Destinations are on their way"
            description="Check back shortly — or start a trip to anywhere you like."
          />
        </div>
      ) : (
        <div
          ref={rail}
          className="no-scrollbar mt-12 flex snap-x snap-mandatory gap-5 overflow-x-auto scroll-smooth px-5 pb-6 sm:px-8 lg:px-[max(2.5rem,calc((100vw-80rem)/2+2.5rem))]"
          tabIndex={0}
          role="group"
          aria-label="Popular destinations"
        >
          {items.map((d, i) => (
            <Reveal key={d.id} delay={Math.min(i, 4) * 90} className="shrink-0 snap-start">
              <Link
                to={`/destinations/${d.slug}`}
                className="group relative isolate flex h-[30rem] w-[19rem] flex-col justify-end overflow-hidden rounded-[2.25rem] bg-black p-7 sm:w-[22rem]"
              >
                <div className="zoom-img absolute inset-0 -z-10">
                  <SafeImage
                    src={sized(d.imageUrl, 800)}
                    alt={d.imageAlt || `${d.name}, ${d.country}`}
                    label={d.name}
                    className="size-full"
                  />
                </div>
                <div
                  className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/15 to-transparent"
                  aria-hidden
                />
                <p className="text-[13px] font-medium text-white/70">
                  {d.region === d.name ? d.country : `${d.region}, ${d.country}`}
                </p>
                <h3 className="mt-1 font-display text-5xl leading-none font-bold text-white">{d.name}</h3>
                <p className="mt-3 line-clamp-2 text-[15px] leading-6 text-white/75">{d.tagline}</p>
                <div className="mt-5 flex items-center justify-between">
                  <span className="text-xs text-white/60">
                    from about{' '}
                    <span className="font-semibold text-white">
                      {money(d.estimatedDailyBudget.budget, d.budgetCurrency)}
                    </span>
                    /day · estimate
                  </span>
                  <span className="inline-flex size-10 items-center justify-center rounded-full bg-white text-ink-900 transition-transform duration-500 group-hover:rotate-45">
                    <ArrowUpRight className="size-5" aria-hidden />
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      )}
      <div className="container-page mt-8">
        <ButtonLink to="/explore" variant="outline">
          See every destination
          <ArrowRight className="size-4" aria-hidden />
        </ButtonLink>
      </div>
    </section>
  );
}

/* ───────────────────────────────────────────────── Planning tools ─── */

function Tools() {
  const [ref, inView] = useInView<HTMLDivElement>({ threshold: 0.3 });
  const days = [
    ['Day 1', 'Arrive, rest and acclimatise', '11:00'],
    ['Day 2', 'Monasteries of the Indus valley', '08:30'],
    ['Day 3', 'Over the pass to the dunes', '07:00'],
  ];
  const split = [
    ['Rohan', 62],
    ['Aarav', 38],
  ] as const;
  return (
    <section className="bg-sand-100 py-28 sm:py-36" aria-labelledby="tools-heading">
      <div className="container-page">
        <Reveal className="mx-auto max-w-3xl text-center">
          <p className="label-mono">After you match — or on your own</p>
          <h2 id="tools-heading" className="mt-4 font-display text-5xl leading-[1.02] font-bold sm:text-7xl">
            Plan it. <span className="text-ink-400">Split it. Talk it through.</span>
          </h2>
        </Reveal>
        <div ref={ref} className="mt-16 grid gap-5 lg:grid-cols-3">
          <Reveal className="hover-lift rounded-[2.25rem] bg-white p-8 shadow-card lg:col-span-2">
            <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white">
              <CalendarRange className="size-6" aria-hidden />
            </span>
            <h3 className="mt-6 font-display text-4xl font-bold">Day-by-day itinerary</h3>
            <p className="mt-2 max-w-md leading-7 text-ink-500">
              Build the plan together, reorder with a tap, and never overwrite each other’s edits.
            </p>
            <ul className="mt-8 space-y-2.5" aria-label="Illustrative itinerary">
              {days.map(([day, title, time], i) => (
                <li
                  key={day}
                  className={cn(
                    'flex items-center gap-4 rounded-2xl bg-sand-100 px-5 py-4 transition-all duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]',
                    inView ? 'translate-x-0 opacity-100' : 'translate-x-10 opacity-0',
                  )}
                  style={{ transitionDelay: `${200 + i * 140}ms` }}
                >
                  <span className="rounded-full bg-ink-900 px-3 py-1 text-xs font-semibold text-white">{day}</span>
                  <span className="flex-1 font-medium text-ink-900">{title}</span>
                  <span className="text-sm text-ink-400 tabular-nums">{time}</span>
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal
            delay={140}
            className="hover-lift flex flex-col rounded-[2.25rem] bg-ink-900 p-8 text-white shadow-card"
          >
            <span className="bg-sunrise inline-flex size-12 items-center justify-center rounded-2xl text-white">
              <Wallet className="size-6" aria-hidden />
            </span>
            <h3 className="mt-6 font-display text-4xl font-bold text-white">Fair splits</h3>
            <p className="mt-2 leading-7 text-white/60">Equal, custom or by percentage — exact to the last paisa.</p>
            <div className="mt-auto space-y-4 pt-8" aria-label="Illustrative split">
              {split.map(([name, pct], i) => (
                <div key={name}>
                  <div className="flex justify-between text-sm">
                    <span className="font-medium">{name}</span>
                    <span className="text-white/60 tabular-nums">{pct}%</span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="bg-sunrise h-full rounded-full transition-[width] duration-[1600ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
                      style={{ width: inView ? `${pct}%` : '0%', transitionDelay: `${400 + i * 160}ms` }}
                    />
                  </div>
                </div>
              ))}
              <p className="pt-1 text-xs text-white/60">We keep the record. No money moves through WanderMatch.</p>
            </div>
          </Reveal>
          {[
            {
              icon: MessageCircle,
              title: 'Real-time chat',
              text: 'Private, persistent, and only ever between two people who both said yes.',
              tone: 'from-[#30d158] to-[#0a84ff]',
            },
            {
              icon: Users,
              title: 'Group trips',
              text: 'Invite friends, assign roles and keep everyone on the same page.',
              tone: 'from-[#ff9f0a] to-[#ff3d77]',
            },
            {
              icon: ShieldCheck,
              title: 'Block and report',
              text: 'Leave any match instantly. Reports go to real moderators, privately.',
              tone: 'from-[#5e5ce6] to-[#bf5af2]',
            },
          ].map((tile, i) => (
            <Reveal key={tile.title} delay={i * 110} className="hover-lift rounded-[2.25rem] bg-white p-8 shadow-card">
              <span
                className={cn(
                  'inline-flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white',
                  tile.tone,
                )}
              >
                <tile.icon className="size-6" aria-hidden />
              </span>
              <h3 className="mt-6 font-display text-2xl font-bold">{tile.title}</h3>
              <p className="mt-2 leading-7 text-ink-500">{tile.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────────────────────────────────────── Safety ─── */

function Safety() {
  const points = [
    ['Mutual consent', 'Strangers cannot message you. Chat exists only after both of you accept.'],
    [
      'You control what is seen',
      'Before a match is mutual, the other person sees a first name and only what you chose to share.',
    ],
    ['Meet in public first', 'Verify plans yourself, tell someone you trust, and never share financial details.'],
    [
      'We cannot vouch for anyone',
      'WanderMatch does not verify identities and cannot guarantee another traveller’s behaviour.',
    ],
  ];
  return (
    <section className="container-page py-28 sm:py-36" aria-labelledby="safety-heading">
      <div className="grid gap-14 lg:grid-cols-[1fr_1.2fr] lg:gap-24">
        <Reveal>
          <p className="label-mono">Safety by design</p>
          <h2 id="safety-heading" className="mt-4 font-display text-5xl leading-[1.02] font-bold sm:text-7xl">
            Meeting a stranger takes <span className="text-gradient">trust.</span>
          </h2>
          <p className="mt-6 max-w-md text-lg leading-8 text-ink-500">
            So the product is built around consent and privacy — and we are honest about what we cannot promise.
          </p>
          <ButtonLink to="/safety" className="mt-8" variant="outline">
            Read the safety guide
            <ArrowRight className="size-4" aria-hidden />
          </ButtonLink>
        </Reveal>
        <ol className="divide-y divide-ink-900/10">
          {points.map(([title, text], i) => (
            <Reveal as="li" key={title} delay={i * 110} className="flex gap-6 py-7 first:pt-0">
              <span className="font-display text-3xl font-bold text-ink-400 tabular-nums">0{i + 1}</span>
              <div>
                <h3 className="text-xl font-semibold">{title}</h3>
                <p className="mt-1.5 leading-7 text-ink-500">{text}</p>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ──────────────────────────────────────────────────────────── CTA ─── */

function Cta({ startTo }: { startTo: string }) {
  return (
    <section className="container-page" aria-labelledby="cta-heading">
      <Reveal className="relative isolate overflow-hidden rounded-[2.75rem] bg-black px-6 py-24 text-center sm:px-12 sm:py-32">
        <div
          className="bg-sunrise absolute -top-40 left-1/4 -z-10 size-[32rem] animate-aurora rounded-full opacity-60 blur-[110px]"
          aria-hidden
        />
        <div
          className="absolute -right-24 -bottom-40 -z-10 size-[30rem] animate-aurora rounded-full bg-[#0a84ff] opacity-50 blur-[110px]"
          style={{ animationDelay: '-7s' }}
          aria-hidden
        />
        <h2
          id="cta-heading"
          className="mx-auto max-w-4xl font-display text-5xl leading-[0.98] font-bold text-white sm:text-8xl"
        >
          Your next trip is waiting.
        </h2>
        <p className="mx-auto mt-6 max-w-xl text-lg leading-8 text-white/70">
          Free to join. Plan alone, bring your friends, or meet the one person heading the same way.
        </p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <ButtonLink to={startTo} size="lg" variant="white">
            Start planning free
            <ArrowRight className="size-5" aria-hidden />
          </ButtonLink>
        </div>
        <p className="mt-6 text-xs text-white/60">For travellers aged 18 and over.</p>
      </Reveal>
    </section>
  );
}

export default function LandingPage() {
  useTitle('Plan solo. Explore together');
  const { user } = useAuth();
  const startTo = user ? '/dashboard' : '/register';
  const duoTo = user ? '/unknown-duo' : '/register';
  return (
    <>
      <Hero startTo={startTo} />
      <Marquee />
      <Experiences duoTo={duoTo} startTo={startTo} />
      <Story />
      <Factors />
      <Destinations />
      <Tools />
      <Safety />
      <Cta startTo={startTo} />
    </>
  );
}
