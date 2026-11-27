import { CalendarRange, Compass, HeartHandshake, Map, MessageCircle, Sparkles, UserPlus, Wallet } from 'lucide-react';
import { ButtonLink, SafeImage } from '@/components/common';
import { useAuth } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { IMAGES } from '@/lib/images';

const JOURNEY = [
  {
    icon: UserPlus,
    title: 'Create your traveller profile',
    text: 'Tell us your interests, travel style, typical budget and the kind of places you like. You decide what other travellers can see.',
  },
  {
    icon: Compass,
    title: 'Explore destinations',
    text: 'Browse a curated guide with highlights, best seasons, safety notes and estimated daily budgets. Estimates are editorial guidance, not live prices.',
  },
  {
    icon: Map,
    title: 'Create a trip',
    text: 'Solo, group or Unknown Duo. Set dates, a budget and who can see it. Group trips can be made public so others can discover them.',
  },
  {
    icon: CalendarRange,
    title: 'Plan it day by day',
    text: 'Add activities with times, locations, notes and estimated costs. On shared trips every member can contribute, and changes are recorded.',
  },
  {
    icon: Wallet,
    title: 'Keep costs fair',
    text: 'Log expenses, split them equally, by amount or by percentage, and see balances per currency. Marking something “settled” is a record only.',
  },
];

const DUO = [
  {
    title: 'Requests, not profiles',
    text: 'You are matched on a specific trip — destination, dates, budget range, interests and travel style — rather than on a general profile.',
  },
  {
    title: 'A transparent score',
    text: 'Destination counts for 30%, overlapping dates 25%, shared interests 25%, budget 15% and travel style 5%. You see the breakdown and plain-language reasons.',
  },
  {
    title: 'One proposal at a time',
    text: 'When a strong enough fit exists, both travellers receive the same proposal and a deadline to answer.',
  },
  {
    title: 'Independent decisions',
    text: 'One acceptance changes nothing for chat. Only when both accept does the conversation open and a shared trip appear.',
  },
  {
    title: 'Always reversible',
    text: 'Decline, unmatch, block or report whenever you need to. A declined pair is not proposed again during a cooling-off period.',
  },
];

export default function AboutPage() {
  useTitle('How it works');
  const { user } = useAuth();
  return (
    <>
      <section className="container-page grid items-center gap-12 py-16 lg:grid-cols-2 lg:py-24">
        <div>
          <p className="text-sm font-bold tracking-widest text-brand-700 uppercase">How it works</p>
          <h1 className="mt-3 font-display text-5xl leading-tight font-bold">
            Travel planning that helps you find your people
          </h1>
          <p className="mt-5 text-lg leading-8 text-ink-600">
            WanderMatch is a planning and discovery platform for solo travellers, friends and anyone open to meeting a
            compatible travel partner. It brings trips, itineraries, shared expenses and a consent-first matching system
            together.
          </p>
          <p className="mt-4 leading-7 text-ink-600">
            We do not sell flights, hotels, insurance or tours, and we do not process payments. You make your own
            bookings wherever you prefer.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink to={user ? '/dashboard' : '/register'}>{user ? 'Open dashboard' : 'Join free'}</ButtonLink>
            <ButtonLink to="/explore" variant="outline">
              Explore destinations
            </ButtonLink>
          </div>
        </div>
        <SafeImage
          src={IMAGES.hikers.src}
          alt={IMAGES.hikers.alt}
          className="h-80 rounded-[2rem] shadow-lift lg:h-[28rem]"
        />
      </section>

      <section className="bg-sand-100 py-20" aria-labelledby="journey-heading">
        <div className="container-page">
          <h2 id="journey-heading" className="font-display text-4xl font-bold">
            From idea to itinerary
          </h2>
          <ol className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {JOURNEY.map((step, i) => (
              <li
                key={step.title}
                className="rounded-[var(--radius-card)] border border-ink-900/8 bg-white p-6 shadow-card"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white">
                    <step.icon className="size-6" aria-hidden />
                  </span>
                  <span className="font-display text-3xl font-bold text-ink-400">0{i + 1}</span>
                </div>
                <h3 className="mt-5 text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-ink-600">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="container-page py-20" aria-labelledby="duo-heading">
        <div className="stagger grid gap-12 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-coral-500 text-white">
              <Sparkles className="size-7" aria-hidden />
            </span>
            <h2 id="duo-heading" className="mt-5 font-display text-4xl font-bold">
              Unknown Duo, step by step
            </h2>
            <p className="mt-4 leading-7 text-ink-600">
              Our signature feature introduces two strangers whose trips genuinely fit. It is designed so that nobody
              can contact you without your say-so.
            </p>
            <div className="mt-6 flex items-start gap-3 rounded-2xl bg-brand-50 p-4 text-sm leading-6 text-brand-900">
              <HeartHandshake className="mt-0.5 size-5 shrink-0" aria-hidden />A verified email address is required to
              create a request or use chat.
            </div>
          </div>
          <ol className="space-y-4">
            {DUO.map((item, i) => (
              <li
                key={item.title}
                className="flex gap-4 rounded-[var(--radius-card)] border border-ink-900/8 bg-white p-5 shadow-card"
              >
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ink-900 text-sm font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-semibold">{item.title}</h3>
                  <p className="mt-1 text-sm leading-6 text-ink-600">{item.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="container-page" aria-labelledby="after-heading">
        <div className="flex flex-col items-start gap-6 rounded-[2rem] bg-ink-950 p-8 text-white sm:p-12 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <MessageCircle className="size-8 text-brand-300" aria-hidden />
            <h2 id="after-heading" className="mt-4 font-display text-3xl font-bold text-white">
              Before you meet anyone new
            </h2>
            <p className="mt-3 leading-7 text-ink-200">
              Matching is only an introduction. Take your time in chat, meet in a public place first, and read our
              safety guidance.
            </p>
          </div>
          <ButtonLink to="/safety" variant="white" size="lg">
            Safety centre
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
