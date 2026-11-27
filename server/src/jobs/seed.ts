/**
 * Development-only seed. Creates fictional travellers, trips, itineraries,
 * expenses, Unknown Duo requests/matches, messages, reports and notifications
 * by calling the same services the API uses — so seeded data obeys every rule.
 *
 *   npm run seed            → seeds an empty database (refuses if users exist)
 *   npm run seed -- --reset → wipes ALL application data first, then seeds
 *
 * Refuses to run in production: these accounts have publicly documented passwords.
 */
import mongoose from 'mongoose';
import { addDays, toISODate, toMinor, type Interest, type TravelStyle } from '@wandermatch/shared';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { isProd } from '../config/env';
import { User } from '../models';
import { hashPassword } from '../services/auth.service';
import * as chat from '../services/chat.service';
import { ensureDestinations } from '../services/destination.service';
import * as expenses from '../services/expense.service';
import * as itinerary from '../services/itinerary.service';
import * as engine from '../services/matching/engine';
import * as safety from '../services/safety.service';
import * as trips from '../services/trip.service';

if (isProd) {
  console.error('Refusing to seed: NODE_ENV is production.');
  process.exit(1);
}

const PASSWORD = 'Travel@123';
const ADMIN_PASSWORD = 'Admin@12345';
const day = (n: number) => toISODate(addDays(new Date(), n));
const inr = (amount: number) => toMinor(amount, 'INR');

interface Person {
  key: string;
  name: string;
  city: string;
  bio: string;
  style: TravelStyle;
  interests: Interest[];
  languages: string[];
  budget: [number, number];
  admin?: boolean;
}

const PEOPLE: Person[] = [
  {
    key: 'admin',
    name: 'Asha Admin',
    city: 'Bengaluru',
    bio: 'Keeps WanderMatch safe and tidy.',
    style: 'cultural-explorer',
    interests: ['culture', 'food', 'history'],
    languages: ['English', 'Kannada'],
    budget: [20000, 60000],
    admin: true,
  },
  {
    key: 'aarav',
    name: 'Aarav Mehta',
    city: 'Mumbai',
    bio: 'Product designer who plans trips around trails and filter coffee.',
    style: 'adventure-seeker',
    interests: ['trekking', 'mountains', 'photography', 'camping', 'food'],
    languages: ['English', 'Hindi', 'Gujarati'],
    budget: [20000, 45000],
  },
  {
    key: 'meera',
    name: 'Meera Iyer',
    city: 'Chennai',
    bio: 'Marine biologist, happiest above 3,000 metres or below 10.',
    style: 'adventure-seeker',
    interests: ['trekking', 'mountains', 'wildlife', 'photography', 'nature'],
    languages: ['English', 'Tamil', 'Hindi'],
    budget: [25000, 50000],
  },
  {
    key: 'kabir',
    name: 'Kabir Singh',
    city: 'Delhi',
    bio: 'Remote engineer. Will detour for good biryani.',
    style: 'digital-nomad',
    interests: ['beaches', 'food', 'nightlife', 'water-sports', 'road-trips'],
    languages: ['English', 'Hindi', 'Punjabi'],
    budget: [30000, 70000],
  },
  {
    key: 'zoya',
    name: 'Zoya Ali',
    city: 'Hyderabad',
    bio: 'Illustrator collecting sunsets and street food stalls.',
    style: 'relaxed-explorer',
    interests: ['beaches', 'food', 'photography', 'culture', 'water-sports'],
    languages: ['English', 'Hindi', 'Urdu', 'Telugu'],
    budget: [25000, 60000],
  },
  {
    key: 'rohan',
    name: 'Rohan Das',
    city: 'Kolkata',
    bio: 'Motorcyclist and amateur astronomer chasing dark skies.',
    style: 'road-trip-enthusiast',
    interests: ['road-trips', 'mountains', 'camping', 'photography', 'adventure'],
    languages: ['English', 'Bengali', 'Hindi'],
    budget: [35000, 80000],
  },
  {
    key: 'ananya',
    name: 'Ananya Rao',
    city: 'Pune',
    bio: 'History teacher who reads every plaque in the museum.',
    style: 'cultural-explorer',
    interests: ['history', 'culture', 'food', 'shopping', 'spiritual'],
    languages: ['English', 'Marathi', 'Hindi'],
    budget: [15000, 40000],
  },
];

await connectDatabase();
const reset = process.argv.includes('--reset');
if (reset) {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  console.log('• wiped existing data (--reset)');
} else if (await User.exists({})) {
  console.error(
    'The database already contains users. Re-run with "npm run seed -- --reset" to wipe it and seed again.',
  );
  await disconnectDatabase();
  process.exit(1);
}
await ensureDestinations();

const id: Record<string, string> = {};
for (const p of PEOPLE) {
  const user = await User.create({
    name: p.name,
    email: `${p.key}@wandermatch.dev`,
    passwordHash: await hashPassword(p.admin ? ADMIN_PASSWORD : PASSWORD),
    dateOfBirth: new Date(Date.UTC(1990 + (p.name.length % 9), p.name.length % 12, 10 + (p.key.length % 15))),
    termsAcceptedAt: new Date(),
    emailVerified: true,
    onboardingCompleted: true,
    role: p.admin ? 'ADMIN' : 'USER',
    lastActiveAt: new Date(),
    profile: {
      bio: p.bio,
      city: p.city,
      country: 'India',
      languages: p.languages,
      interests: p.interests,
      preferredDestinations: ['Manali', 'Goa', 'Bali'],
      travelStyle: p.style,
      budgetMinMinor: inr(p.budget[0]),
      budgetMaxMinor: inr(p.budget[1]),
      tripDuration: 'week',
      accommodation: 'hostel',
      foodPreference: 'no-preference',
      adventureLevel: 'moderate',
    },
  });
  id[p.key] = String(user._id);
}
console.log(`• created ${PEOPLE.length} users`);

// ── Trips ───────────────────────────────────────────────────────────────────
const solo = await trips.createTrip(id.ananya!, {
  title: 'Rajasthan heritage loop',
  description: 'Forts, stepwells and too much kachori.',
  destination: 'Jaipur',
  country: 'India',
  startDate: day(21),
  endDate: day(26),
  budgetMinor: inr(28000),
  currency: 'INR',
  maxTravelers: 1,
  type: 'SOLO',
  status: 'OPEN',
  visibility: 'PRIVATE',
  travelStyle: 'cultural-explorer',
  interests: ['history', 'culture', 'food'],
  accommodation: 'homestay',
});
const group = await trips.createTrip(id.rohan!, {
  title: 'Ladakh on two wheels',
  description:
    'Leh – Nubra – Pangong circuit. Riders and pillions welcome; we keep an easy pace and acclimatise properly.',
  destination: 'Leh-Ladakh',
  country: 'India',
  startDate: day(45),
  endDate: day(54),
  budgetMinor: inr(65000),
  currency: 'INR',
  maxTravelers: 5,
  type: 'GROUP',
  status: 'OPEN',
  visibility: 'PUBLIC',
  travelStyle: 'road-trip-enthusiast',
  interests: ['road-trips', 'mountains', 'camping', 'photography'],
  accommodation: 'camping',
});
await trips.createTrip(id.zoya!, {
  title: 'Slow week in Bali',
  description:
    'Ubud studios, rice-terrace walks and a couple of beach days. Looking for two or three easy-going people.',
  destination: 'Bali',
  country: 'Indonesia',
  startDate: day(70),
  endDate: day(77),
  budgetMinor: toMinor(900, 'USD'),
  currency: 'USD',
  maxTravelers: 4,
  type: 'GROUP',
  status: 'OPEN',
  visibility: 'PUBLIC',
  travelStyle: 'relaxed-explorer',
  interests: ['beaches', 'culture', 'food', 'photography'],
  accommodation: 'rental',
});
await trips.createTrip(id.ananya!, {
  title: 'Temples and tea in Kyoto',
  description: 'Autumn colours, temple mornings and long lunches.',
  destination: 'Kyoto',
  country: 'Japan',
  startDate: day(110),
  endDate: day(118),
  budgetMinor: toMinor(250000, 'JPY'),
  currency: 'JPY',
  maxTravelers: 3,
  type: 'GROUP',
  status: 'OPEN',
  visibility: 'PUBLIC',
  travelStyle: 'cultural-explorer',
  interests: ['culture', 'history', 'food'],
  accommodation: 'hotel',
});
await trips.inviteMember(group.id, id.rohan!, 'aarav@wandermatch.dev');
await trips.respondToInvitation(group.id, id.aarav!, true);
await trips.inviteMember(group.id, id.rohan!, 'kabir@wandermatch.dev'); // left pending on purpose
console.log('• created trips, memberships and an open invitation');

// ── Itinerary & expenses on the group trip ──────────────────────────────────
for (const a of [
  {
    day: 1,
    title: 'Arrive in Leh and rest',
    category: 'RELAXATION' as const,
    startTime: '11:00',
    notes: 'No exertion today — acclimatise.',
  },
  {
    day: 1,
    title: 'Evening walk to Shanti Stupa',
    category: 'SIGHTSEEING' as const,
    startTime: '17:00',
    endTime: '18:30',
  },
  {
    day: 2,
    title: 'Thiksey and Hemis monasteries',
    category: 'SIGHTSEEING' as const,
    startTime: '08:30',
    estimatedCostMinor: inr(600),
  },
  {
    day: 3,
    title: 'Ride to Nubra via Khardung La',
    category: 'TRANSPORTATION' as const,
    startTime: '07:00',
    estimatedCostMinor: inr(2500),
    notes: 'Carry permits and warm layers.',
  },
  { day: 3, title: 'Camp at Hunder dunes', category: 'ACCOMMODATION' as const, estimatedCostMinor: inr(3000) },
]) {
  await itinerary.createActivity(group.id, id.rohan!, {
    endTime: null,
    location: '',
    notes: '',
    estimatedCostMinor: null,
    startTime: null,
    ...a,
  });
}
await itinerary.createActivity(solo.id, id.ananya!, {
  day: 1,
  title: 'Amber Fort at opening time',
  category: 'SIGHTSEEING',
  startTime: '08:00',
  endTime: '11:00',
  location: 'Amer',
  notes: '',
  estimatedCostMinor: inr(500),
});
const both = [id.rohan!, id.aarav!];
await expenses.createExpense(group.id, id.rohan!, {
  description: 'Bike rental deposit',
  category: 'TRANSPORT',
  amountMinor: inr(12000),
  currency: 'INR',
  date: day(-2),
  payer: id.rohan!,
  participants: both,
  splitMethod: 'EQUAL',
  notes: '',
});
await expenses.createExpense(group.id, id.aarav!, {
  description: 'Inner Line Permits',
  category: 'FEES',
  amountMinor: inr(1300),
  currency: 'INR',
  date: day(-1),
  payer: id.aarav!,
  participants: both,
  splitMethod: 'PERCENTAGE',
  percentages: { [id.rohan!]: 50, [id.aarav!]: 50 },
  notes: '',
});
await expenses.createExpense(group.id, id.rohan!, {
  description: 'Camping gear',
  category: 'SHOPPING',
  amountMinor: inr(4500),
  currency: 'INR',
  date: day(-1),
  payer: id.rohan!,
  participants: both,
  splitMethod: 'CUSTOM',
  customAmounts: { [id.rohan!]: inr(3000), [id.aarav!]: inr(1500) },
  notes: 'Rohan keeps the stove.',
});
console.log('• created itinerary items and expenses');

// ── Unknown Duo ─────────────────────────────────────────────────────────────
const duo = (o: Record<string, unknown>) =>
  ({
    accommodation: 'hostel' as const,
    note: '',
    minOverlapDays: 2,
    discoverable: true,
    expiresInDays: 30,
    currency: 'INR' as const,
    ...o,
  }) as Parameters<typeof engine.createRequest>[1];
// 1) Aarav + Meera: an open proposal waiting for both decisions.
await engine.createRequest(
  id.aarav!,
  duo({
    destination: 'Manali',
    country: 'India',
    startDate: day(30),
    endDate: day(37),
    budgetMinMinor: inr(20000),
    budgetMaxMinor: inr(40000),
    interests: ['trekking', 'mountains', 'photography', 'camping'],
    travelStyle: 'adventure-seeker',
    note: 'Keen on Hampta Pass if the weather holds.',
  }),
);
await engine.createRequest(
  id.meera!,
  duo({
    destination: 'Manali',
    country: 'India',
    startDate: day(32),
    endDate: day(38),
    budgetMinMinor: inr(25000),
    budgetMaxMinor: inr(45000),
    interests: ['trekking', 'mountains', 'photography', 'wildlife'],
    travelStyle: 'adventure-seeker',
    note: 'Early starts, slow evenings.',
  }),
);
// 2) Kabir + Zoya: mutually accepted, with a conversation and a shared trip.
await engine.createRequest(
  id.kabir!,
  duo({
    destination: 'Goa',
    country: 'India',
    startDate: day(14),
    endDate: day(20),
    budgetMinMinor: inr(30000),
    budgetMaxMinor: inr(60000),
    interests: ['beaches', 'food', 'water-sports', 'nightlife'],
    travelStyle: 'digital-nomad',
    accommodation: 'rental',
  }),
);
const goa = await engine.createRequest(
  id.zoya!,
  duo({
    destination: 'Goa',
    country: 'India',
    startDate: day(15),
    endDate: day(21),
    budgetMinMinor: inr(25000),
    budgetMaxMinor: inr(55000),
    interests: ['beaches', 'food', 'water-sports', 'photography'],
    travelStyle: 'relaxed-explorer',
    accommodation: 'rental',
  }),
);
if (!goa.match) throw new Error('Seed expected the Goa requests to match');
await engine.decide(goa.match.id, id.kabir!, 'ACCEPT');
const mutual = await engine.decide(goa.match.id, id.zoya!, 'ACCEPT');
for (const [who, text] of [
  ['kabir', 'Hey Zoya! Looks like we both picked South Goa 🌴'],
  ['zoya', 'Hi Kabir! Yes — Palolem or Agonda? I vote quiet beaches.'],
  ['kabir', 'Agonda it is. Shall we meet at the café by the church on day one?'],
  ['zoya', 'Perfect, public place and good coffee. I will add it to the itinerary.'],
] as const) {
  await chat.sendMessage(goa.match.id, id[who]!, text);
}
await chat.markConversationRead(goa.match.id, id.kabir!);
if (mutual.sharedTripId) {
  await itinerary.createActivity(mutual.sharedTripId, id.zoya!, {
    day: 1,
    title: 'Meet at the café by the church',
    category: 'FOOD',
    startTime: '10:30',
    endTime: null,
    location: 'Agonda',
    notes: 'First meet-up in a public place.',
    estimatedCostMinor: null,
  });
  await expenses.createExpense(mutual.sharedTripId, id.kabir!, {
    description: 'Scooter rental (2 days)',
    category: 'TRANSPORT',
    amountMinor: inr(1600),
    currency: 'INR',
    date: day(-1),
    payer: id.kabir!,
    participants: [id.kabir!, id.zoya!],
    splitMethod: 'EQUAL',
    notes: '',
  });
}
// 3) Rohan: still searching, with nobody compatible yet.
await engine.createRequest(
  id.rohan!,
  duo({
    destination: 'Spiti Valley',
    country: 'India',
    startDate: day(80),
    endDate: day(90),
    budgetMinMinor: inr(35000),
    budgetMaxMinor: inr(70000),
    interests: ['road-trips', 'mountains', 'camping', 'photography'],
    travelStyle: 'road-trip-enthusiast',
    accommodation: 'camping',
  }),
);
console.log('• created Unknown Duo requests: one open proposal, one mutual match with chat, one still searching');

// ── Saved items and a report for the moderation queue ───────────────────────
await trips.saveItem(id.meera!, 'TRIP', group.id);
await safety.createReport(id.ananya!, {
  targetType: 'TRIP',
  targetId: group.id,
  reason: 'OTHER',
  description: 'Seed data: example report so the moderation queue is not empty.',
});
console.log('• created a saved trip and a sample report');

console.log(`
Seed complete. Development accounts (never use in production):

  Admin      admin@wandermatch.dev   / ${ADMIN_PASSWORD}
  Travellers aarav@ · meera@ · kabir@ · zoya@ · rohan@ · ananya@wandermatch.dev / ${PASSWORD}

  aarav + meera → open Unknown Duo proposal (accept from both to unlock chat)
  kabir + zoya  → mutual match with chat history and a shared trip
  rohan         → owns the public Ladakh group trip (aarav is a member, kabir is invited)
`);
await disconnectDatabase();
process.exit(0);
