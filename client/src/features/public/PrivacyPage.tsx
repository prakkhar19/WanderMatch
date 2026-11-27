import { Link } from 'react-router';
import { useTitle } from '@/hooks';

export default function PrivacyPage() {
  useTitle('Privacy policy');
  return (
    <article className="container-page max-w-3xl py-14 lg:py-20">
      <p className="text-sm font-bold tracking-widest text-brand-700 uppercase">Legal</p>
      <h1 className="mt-3 font-display text-5xl font-semibold">Privacy policy</h1>
      <p className="mt-4 text-ink-600">
        What we collect, why, who can see it and how long we keep it — written to match how WanderMatch actually works.
        We do not claim certification under any specific privacy regulation.
      </p>

      <div className="prose-legal">
        <h2>1. Information you give us</h2>
        <ul>
          <li>
            <strong>Account:</strong> name, email address, date of birth (to confirm you are 18 or older) and a
            password. Passwords are stored only as a one-way hash; nobody at WanderMatch can read them.
          </li>
          <li>
            <strong>Traveller profile:</strong> optional photo, bio, city and country, languages, interests, travel
            style, typical budget range, preferred trip length, accommodation, food and adventure preferences.
          </li>
          <li>
            <strong>Trips and planning:</strong> trips, memberships and invitations, itinerary activities, expenses,
            shares and settlement records.
          </li>
          <li>
            <strong>Unknown Duo:</strong> matching requests (destination, dates, budget range, interests, travel style,
            a short note), match proposals, your decisions and the compatibility score.
          </li>
          <li>
            <strong>Messages:</strong> the content of chats with your mutual matches, and when they were read.
          </li>
          <li>
            <strong>Safety:</strong> blocks, reports you file and messages sent through the contact form.
          </li>
        </ul>

        <h2>2. Information created when you use the service</h2>
        <ul>
          <li>
            Sign-in sessions, including the browser description and IP address used, so you can be signed out and so
            suspicious activity can be detected.
          </li>
          <li>The time you were last active, and a history of changes to shared trips.</li>
          <li>Technical server logs. Cookies, tokens and passwords are removed from logs.</li>
        </ul>
        <p>We do not collect or track your live location, and we do not use advertising or analytics trackers.</p>

        <h2>3. Cookies</h2>
        <p>WanderMatch uses only cookies that are necessary to keep you signed in and to protect your account:</p>
        <ul>
          <li>
            a short-lived session cookie and a longer-lived refresh cookie, both HTTP-only so that scripts in the page
            cannot read them;
          </li>
          <li>a security cookie used to protect against cross-site request forgery.</li>
        </ul>
        <p>We do not store sign-in tokens in your browser’s local storage, and we set no marketing cookies.</p>

        <h2>4. Who can see what</h2>
        <ul>
          <li>
            <strong>Never shown to other travellers:</strong> your email address, date of birth, password, sessions and
            settings.
          </li>
          <li>
            <strong>Your profile:</strong> you choose whether any signed-in traveller, only people you share a trip or
            match with, or only your mutual matches can see your full profile. You can also hide your age and city.
          </li>
          <li>
            <strong>Unknown Duo before mutual acceptance:</strong> the other traveller sees your first name, the profile
            details you allow, and your request’s destination, dates, budget range, interests, travel style and note.
            You can opt out of appearing in candidate previews.
          </li>
          <li>
            <strong>Trips:</strong> private trips are visible to members only. Public trips show their summary to
            others; itineraries and expenses are always members-only.
          </li>
          <li>
            <strong>Messages:</strong> visible only to the two people in the match. Moderators see a message only if it
            is reported.
          </li>
          <li>
            <strong>Reports:</strong> visible to administrators. The person reported is not told who reported them.
          </li>
        </ul>

        <h2>5. How we use information</h2>
        <p>
          To run the features you use — planning, matching, chat and notifications; to keep the community safe through
          moderation; and to send service emails such as verification links, password resets and, if you allow them,
          match and invitation alerts. You control optional emails and in-app notifications in{' '}
          <Link to="/settings">Settings</Link>.
        </p>

        <h2>6. Services we rely on</h2>
        <p>
          Depending on how WanderMatch is deployed, data is stored in a hosted MongoDB database, emails are sent through
          an SMTP email provider, and profile photos may be stored with an image hosting provider. Destination
          photographs are loaded from Unsplash, which means your browser requests those images from Unsplash’s servers.
          We do not sell your personal information.
        </p>

        <h2>7. How long we keep it</h2>
        <ul>
          <li>
            <strong>Notifications</strong> are deleted automatically 180 days after they are created.
          </li>
          <li>
            <strong>Sign-in sessions</strong> expire after 30 days without use; verification and reset links expire
            within 24 hours and one hour respectively.
          </li>
          <li>
            <strong>Account deletion:</strong> when you request deletion your account is deactivated immediately, you
            are signed out everywhere and removed from matching and chat. After a 30-day grace period your personal data
            is anonymised: your name, email, date of birth, photo and profile are erased, and your notifications and
            saved items are deleted.
          </li>
          <li>
            <strong>What remains after anonymisation:</strong> content other people rely on — messages they received
            from you and shared expense records — stays, attributed to an anonymous “Deleted traveller”.
          </li>
          <li>
            <strong>Moderation records</strong> such as reports and the administrative audit log are kept so that safety
            decisions can be reviewed.
          </li>
        </ul>

        <h2>8. Your choices</h2>
        <ul>
          <li>Edit or remove profile details at any time from your profile.</li>
          <li>Change visibility, discoverability and notification preferences in Settings.</li>
          <li>Block other travellers, and unmatch whenever you wish.</li>
          <li>
            Request deletion of your account from Settings. To reverse a deletion request during the 30-day grace
            period, contact us.
          </li>
        </ul>

        <h2>9. Security</h2>
        <p>
          We hash passwords, use HTTP-only cookies, rotate sign-in tokens, validate requests on the server and limit
          repeated attempts. No online service can promise perfect security; please use a unique password.
        </p>

        <h2>10. Contact</h2>
        <p>
          Questions or requests about your data can be sent through the <Link to="/contact">contact form</Link>.
        </p>
      </div>
    </article>
  );
}
