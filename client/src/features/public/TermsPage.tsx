import { Link } from 'react-router';
import { useTitle } from '@/hooks';

export default function TermsPage() {
  useTitle('Terms of use');
  return (
    <article className="container-page max-w-3xl py-14 lg:py-20">
      <p className="text-sm font-bold tracking-widest text-brand-700 uppercase">Legal</p>
      <h1 className="mt-3 font-display text-5xl font-semibold">Terms of use</h1>
      <p className="mt-4 text-ink-600">
        A plain-language summary of the rules for using WanderMatch. These terms describe how the product works today;
        they are not a substitute for legal advice.
      </p>

      <div className="prose-legal">
        <h2>1. What WanderMatch is</h2>
        <p>
          WanderMatch is a travel planning and travel-partner discovery platform. You can create solo and group trips,
          plan itineraries, record shared expenses and, through Unknown Duo, be introduced to another traveller with
          compatible plans.
        </p>
        <p>
          WanderMatch is not a travel agent, tour operator, booking service, insurer or payment provider. We do not sell
          or arrange flights, accommodation, insurance or activities, and no money moves through the platform.
        </p>

        <h2>2. Who can use it</h2>
        <ul>
          <li>You must be at least 18 years old. We ask for your date of birth and check it when you register.</li>
          <li>You must provide accurate information and keep your password confidential.</li>
          <li>Unknown Duo matching, chat and trip invitations require a verified email address.</li>
          <li>One person, one account. Do not create an account for someone else or impersonate anyone.</li>
        </ul>

        <h2>3. Meeting other travellers</h2>
        <p>
          WanderMatch confirms that an email address works. It does not verify identity, run background checks, or vouch
          for any traveller.{' '}
          <strong>We cannot guarantee another user’s identity, safety, behaviour or reliability.</strong> You are solely
          responsible for your interactions, and for deciding whether to meet or travel with someone.
        </p>
        <p>
          Please follow the guidance in our <Link to="/safety">safety centre</Link>: meet in public first, verify
          arrangements independently, never share financial credentials and tell a trusted contact about your plans.
        </p>

        <h2>4. Acceptable use</h2>
        <p>
          You agree to follow our <Link to="/safety#guidelines">community guidelines</Link>. In particular you must not
          harass or threaten others, ask other users for money or financial details, post spam or advertising, share
          other people’s private information, or try to get around a block, an unmatch or a suspension.
        </p>

        <h2>5. Your content</h2>
        <p>
          You keep ownership of what you add — profile details, trips, itineraries, expenses and messages. You give us
          permission to store and display it as needed to run the service, for example showing a public trip in Explore
          or delivering a message to your match.
        </p>
        <p>
          Do not upload anything you do not have the right to share. Profile photos must be JPEG, PNG or WebP images of
          up to 2 MB.
        </p>

        <h2>6. Information we show you</h2>
        <p>
          Destination descriptions, best seasons and daily budgets are editorial estimates for planning. They are not
          live prices, availability or official travel advice. Always check current conditions, entry requirements and
          advisories yourself.
        </p>
        <p>
          Compatibility scores are calculated from the trip details two travellers entered. They indicate how well plans
          fit, not how well people will get along.
        </p>

        <h2>7. Expenses and settlements</h2>
        <p>
          The expense splitter is a record-keeping tool. Marking an expense or a balance as “settled” records what
          members tell us — it does not transfer money and is not proof of payment.
        </p>

        <h2>8. Moderation, suspension and closure</h2>
        <ul>
          <li>
            You can report travellers, trips, matches and messages. Moderators review reports and may hide content, or
            suspend or permanently disable accounts.
          </li>
          <li>
            An account reported by several different travellers within a short period may be suspended automatically
            until it has been reviewed.
          </li>
          <li>
            You can request deletion of your account at any time from Settings. See the{' '}
            <Link to="/privacy">privacy policy</Link> for what happens to your data.
          </li>
        </ul>

        <h2>9. Availability and liability</h2>
        <p>
          We work to keep WanderMatch available and accurate but provide it “as is”, without guarantees of uninterrupted
          service. To the extent the law allows, WanderMatch is not liable for losses arising from your travel, your
          dealings with other users, or reliance on estimates shown in the product.
        </p>

        <h2>10. Changes and contact</h2>
        <p>
          If these terms change in a meaningful way we will update this page. Questions are welcome through the{' '}
          <Link to="/contact">contact form</Link>.
        </p>
      </div>
    </article>
  );
}
