import {
  AlertTriangle,
  Ban,
  Banknote,
  Eye,
  Flag,
  HeartHandshake,
  MapPin,
  Phone,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { ButtonLink, Notice } from '@/components/common';
import { useTitle } from '@/hooks';

const GUIDANCE = [
  {
    icon: MapPin,
    title: 'Meet in public first',
    text: 'Arrange your first meeting somewhere busy and public — a café, a station concourse, a hostel common room. Make your own way there and back.',
  },
  {
    icon: UserCheck,
    title: 'Verify arrangements independently',
    text: 'Check bookings, operators and plans yourself. Do not rely only on what another traveller tells you, and keep control of your own reservations.',
  },
  {
    icon: Banknote,
    title: 'Never share financial credentials',
    text: 'Do not send money, card details, one-time passwords, UPI PINs or banking logins to someone you met here. Report anyone who asks.',
  },
  {
    icon: Phone,
    title: 'Tell a trusted contact',
    text: 'Share your itinerary, who you are meeting and when you expect to check in with a friend or family member. Agree what they should do if they do not hear from you.',
  },
  {
    icon: Eye,
    title: 'Take your time',
    text: 'Chat for as long as you need before committing. A video call before travelling together is a sensible step. It is always fine to change your mind.',
  },
  {
    icon: AlertTriangle,
    title: 'Trust your instincts',
    text: 'If something feels off, leave. Unmatch, block and report. In an emergency contact local emergency services first — WanderMatch is not an emergency service.',
  },
];

const GUIDELINES = [
  'Be honest about who you are, your plans and your expectations.',
  'Treat every traveller with respect. Harassment, hate speech, threats and sexual pressure are not tolerated.',
  'Do not ask other travellers for money, deposits, loans or financial details.',
  'No spam, advertising, recruitment or selling of tours and services through matches or chat.',
  'Respect a “no”. Do not try to contact someone elsewhere after they decline, unmatch or block you.',
  'Do not share another traveller’s personal information, messages or photos without their consent.',
  'You must be 18 or older, and use only one account that is your own.',
];

export default function SafetyPage() {
  useTitle('Safety centre');
  return (
    <div className="container-page py-14 lg:py-20">
      <header className="max-w-3xl">
        <p className="text-sm font-bold tracking-widest text-brand-700 uppercase">Safety centre</p>
        <h1 className="mt-3 font-display text-5xl leading-tight font-bold">Travel together, safely</h1>
        <p className="mt-5 text-lg leading-8 text-ink-600">
          WanderMatch introduces people who do not know each other. That can lead to great trips — and it deserves real
          care. Please read this page before meeting or travelling with anyone you met here.
        </p>
      </header>

      <div className="mt-8">
        <Notice tone="warning" icon={AlertTriangle} title="What we cannot promise">
          WanderMatch cannot guarantee another user’s identity, safety, behaviour or reliability. We confirm that an
          email address works and that people state they are 18 or older; we do not run identity or background checks.
          You are responsible for your own decisions and safety.
        </Notice>
      </div>

      <section className="mt-16" aria-labelledby="guidance-heading">
        <h2 id="guidance-heading" className="font-display text-3xl font-bold">
          Six habits that keep you safer
        </h2>
        <ul className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {GUIDANCE.map((item) => (
            <li
              key={item.title}
              className="rounded-[var(--radius-card)] border border-ink-900/8 bg-white p-6 shadow-card"
            >
              <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white">
                <item.icon className="size-6" aria-hidden />
              </span>
              <h3 className="mt-5 text-lg font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm leading-6 text-ink-600">{item.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-20 grid gap-10 lg:grid-cols-2" aria-labelledby="built-in-heading">
        <div>
          <h2 id="built-in-heading" className="font-display text-3xl font-bold">
            What is built into the product
          </h2>
          <ul className="mt-7 space-y-5">
            <li className="flex gap-4">
              <HeartHandshake className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
              <div>
                <h3 className="font-semibold">Mutual consent before contact</h3>
                <p className="mt-1 text-sm leading-6 text-ink-600">
                  A match proposal never opens a conversation by itself. Chat unlocks only after both travellers accept,
                  and closes immediately if either unmatches.
                </p>
              </div>
            </li>
            <li className="flex gap-4">
              <ShieldCheck className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
              <div>
                <h3 className="font-semibold">Limited information for strangers</h3>
                <p className="mt-1 text-sm leading-6 text-ink-600">
                  Before mutual acceptance, others see your first name, the profile details you chose to share and your
                  trip preferences. Your email, date of birth and itineraries are not shown. We do not track or share
                  live location.
                </p>
              </div>
            </li>
            <li className="flex gap-4">
              <Ban className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
              <div>
                <h3 className="font-semibold">Blocking</h3>
                <p className="mt-1 text-sm leading-6 text-ink-600">
                  Block anyone from their profile. It ends any match between you, closes chat, hides your profiles and
                  public trips from each other and stops you being matched again. The other person is not notified.
                </p>
              </div>
            </li>
            <li className="flex gap-4">
              <Flag className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
              <div>
                <h3 className="font-semibold">Reporting</h3>
                <p className="mt-1 text-sm leading-6 text-ink-600">
                  Report a traveller, trip, match or individual message. Reports are reviewed by our moderators, who can
                  hide content and suspend or ban accounts. The person you report is never told who reported them.
                </p>
              </div>
            </li>
            <li className="flex gap-4">
              <Users className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
              <div>
                <h3 className="font-semibold">Automatic safeguards</h3>
                <p className="mt-1 text-sm leading-6 text-ink-600">
                  An account reported by several different travellers in a short period is suspended automatically until
                  a moderator has reviewed it.
                </p>
              </div>
            </li>
          </ul>
        </div>

        <div id="guidelines" className="scroll-mt-24 rounded-[var(--radius-card)] bg-ink-950 p-7 text-white sm:p-9">
          <h2 className="font-display text-3xl font-bold text-white">Community guidelines</h2>
          <p className="mt-3 text-sm leading-6 text-ink-200">
            Everyone using WanderMatch agrees to these. Breaking them can lead to content being hidden, or your account
            being suspended or permanently disabled.
          </p>
          <ol className="mt-6 space-y-3.5">
            {GUIDELINES.map((rule, i) => (
              <li key={rule} className="flex gap-3 text-sm leading-6 text-ink-100">
                <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                  {i + 1}
                </span>
                {rule}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section
        className="mt-16 flex flex-col items-start gap-5 rounded-[var(--radius-card)] border border-ink-900/8 bg-white p-7 shadow-card sm:flex-row sm:items-center sm:justify-between"
        aria-labelledby="help-heading"
      >
        <div>
          <h2 id="help-heading" className="text-xl font-semibold">
            Need to tell us something?
          </h2>
          <p className="mt-1 text-sm leading-6 text-ink-600">
            Use the report option on a profile, trip, match or message, or write to our team. For anything urgent or
            dangerous, contact local emergency services.
          </p>
        </div>
        <ButtonLink to="/contact" variant="outline" className="shrink-0">
          Contact the team
        </ButtonLink>
      </section>
    </div>
  );
}
