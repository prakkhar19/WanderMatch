/** Shared domain constants — single source of truth for client and server. */

export const INTERESTS = [
  'adventure',
  'trekking',
  'mountains',
  'beaches',
  'food',
  'photography',
  'culture',
  'history',
  'nightlife',
  'road-trips',
  'wildlife',
  'camping',
  'backpacking',
  'nature',
  'shopping',
  'water-sports',
  'spiritual',
] as const;
export type Interest = (typeof INTERESTS)[number];

export const INTEREST_LABELS: Record<Interest, string> = {
  adventure: 'Adventure',
  trekking: 'Trekking',
  mountains: 'Mountains',
  beaches: 'Beaches',
  food: 'Food',
  photography: 'Photography',
  culture: 'Culture',
  history: 'History',
  nightlife: 'Nightlife',
  'road-trips': 'Road trips',
  wildlife: 'Wildlife',
  camping: 'Camping',
  backpacking: 'Backpacking',
  nature: 'Nature',
  shopping: 'Shopping',
  'water-sports': 'Water sports',
  spiritual: 'Spiritual travel',
};

export const TRAVEL_STYLES = [
  'budget-backpacker',
  'adventure-seeker',
  'relaxed-explorer',
  'luxury-traveler',
  'cultural-explorer',
  'digital-nomad',
  'road-trip-enthusiast',
  'nature-lover',
] as const;
export type TravelStyle = (typeof TRAVEL_STYLES)[number];

export const TRAVEL_STYLE_LABELS: Record<TravelStyle, string> = {
  'budget-backpacker': 'Budget backpacker',
  'adventure-seeker': 'Adventure seeker',
  'relaxed-explorer': 'Relaxed explorer',
  'luxury-traveler': 'Luxury traveler',
  'cultural-explorer': 'Cultural explorer',
  'digital-nomad': 'Digital nomad',
  'road-trip-enthusiast': 'Road-trip enthusiast',
  'nature-lover': 'Nature lover',
};

export const ACCOMMODATIONS = ['hostel', 'hotel', 'homestay', 'resort', 'camping', 'rental', 'any'] as const;
export type Accommodation = (typeof ACCOMMODATIONS)[number];
export const ACCOMMODATION_LABELS: Record<Accommodation, string> = {
  hostel: 'Hostel',
  hotel: 'Hotel',
  homestay: 'Homestay',
  resort: 'Resort',
  camping: 'Camping',
  rental: 'Apartment / rental',
  any: 'No preference',
};

export const TRIP_DURATIONS = ['weekend', 'short', 'week', 'two-weeks', 'long'] as const;
export type TripDuration = (typeof TRIP_DURATIONS)[number];
export const TRIP_DURATION_LABELS: Record<TripDuration, string> = {
  weekend: 'Weekend (2–3 days)',
  short: 'Short break (4–6 days)',
  week: 'About a week',
  'two-weeks': 'Two weeks',
  long: 'A month or longer',
};

export const FOOD_PREFERENCES = ['vegetarian', 'vegan', 'non-vegetarian', 'jain', 'halal', 'no-preference'] as const;
export type FoodPreference = (typeof FOOD_PREFERENCES)[number];
export const FOOD_PREFERENCE_LABELS: Record<FoodPreference, string> = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  'non-vegetarian': 'Non-vegetarian',
  jain: 'Jain',
  halal: 'Halal',
  'no-preference': 'No preference',
};

export const ADVENTURE_LEVELS = ['easy', 'moderate', 'challenging'] as const;
export type AdventureLevel = (typeof ADVENTURE_LEVELS)[number];
export const ADVENTURE_LEVEL_LABELS: Record<AdventureLevel, string> = {
  easy: 'Easy-going',
  moderate: 'Moderate',
  challenging: 'Challenging',
};

export const TRIP_TYPES = ['SOLO', 'GROUP', 'UNKNOWN_DUO'] as const;
export type TripType = (typeof TRIP_TYPES)[number];
export const TRIP_TYPE_LABELS: Record<TripType, string> = {
  SOLO: 'Solo',
  GROUP: 'Group',
  UNKNOWN_DUO: 'Unknown Duo',
};

export const TRIP_STATUSES = ['DRAFT', 'OPEN', 'FULL', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];
export const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  DRAFT: 'Draft',
  OPEN: 'Open',
  FULL: 'Full',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const TRIP_VISIBILITIES = ['PRIVATE', 'PUBLIC'] as const;
export type TripVisibility = (typeof TRIP_VISIBILITIES)[number];

export const MEMBER_ROLES = ['OWNER', 'MEMBER'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];
export const MEMBERSHIP_STATUSES = ['INVITED', 'ACTIVE', 'DECLINED', 'REMOVED', 'LEFT'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const MATCH_REQUEST_STATUSES = [
  'SEARCHING',
  'PROPOSED',
  'MATCHED',
  'CANCELLED',
  'EXPIRED',
  'COMPLETED',
] as const;
export type MatchRequestStatus = (typeof MATCH_REQUEST_STATUSES)[number];
export const MATCH_REQUEST_STATUS_LABELS: Record<MatchRequestStatus, string> = {
  SEARCHING: 'Searching',
  PROPOSED: 'Proposal pending',
  MATCHED: 'Matched',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
  COMPLETED: 'Completed',
};

export const MATCH_STATUSES = [
  'PENDING_ACCEPTANCE',
  'PARTIALLY_ACCEPTED',
  'MUTUALLY_ACCEPTED',
  'REJECTED',
  'EXPIRED',
  'CANCELLED',
  'COMPLETED',
] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];
export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  PENDING_ACCEPTANCE: 'Awaiting decisions',
  PARTIALLY_ACCEPTED: 'One traveller accepted',
  MUTUALLY_ACCEPTED: 'Mutual match',
  REJECTED: 'Declined',
  EXPIRED: 'Expired',
  CANCELLED: 'Ended',
  COMPLETED: 'Completed',
};
/** Statuses in which a proposal still awaits decisions. */
export const MATCH_OPEN_STATUSES: MatchStatus[] = ['PENDING_ACCEPTANCE', 'PARTIALLY_ACCEPTED'];
/** Statuses that occupy the unique "active pair" slot. */
export const MATCH_ACTIVE_STATUSES: MatchStatus[] = ['PENDING_ACCEPTANCE', 'PARTIALLY_ACCEPTED', 'MUTUALLY_ACCEPTED'];

export const DECISIONS = ['PENDING', 'ACCEPTED', 'REJECTED'] as const;
export type Decision = (typeof DECISIONS)[number];

export const ITINERARY_CATEGORIES = [
  'SIGHTSEEING',
  'FOOD',
  'ADVENTURE',
  'TRANSPORTATION',
  'ACCOMMODATION',
  'SHOPPING',
  'RELAXATION',
  'OTHER',
] as const;
export type ItineraryCategory = (typeof ITINERARY_CATEGORIES)[number];
export const ITINERARY_CATEGORY_LABELS: Record<ItineraryCategory, string> = {
  SIGHTSEEING: 'Sightseeing',
  FOOD: 'Food',
  ADVENTURE: 'Adventure',
  TRANSPORTATION: 'Transportation',
  ACCOMMODATION: 'Accommodation',
  SHOPPING: 'Shopping',
  RELAXATION: 'Relaxation',
  OTHER: 'Other',
};

export const EXPENSE_CATEGORIES = [
  'ACCOMMODATION',
  'FOOD',
  'TRANSPORT',
  'ACTIVITIES',
  'SHOPPING',
  'FEES',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  ACCOMMODATION: 'Accommodation',
  FOOD: 'Food & drink',
  TRANSPORT: 'Transport',
  ACTIVITIES: 'Activities',
  SHOPPING: 'Shopping',
  FEES: 'Fees & permits',
  OTHER: 'Other',
};

export const SPLIT_METHODS = ['EQUAL', 'CUSTOM', 'PERCENTAGE'] as const;
export type SplitMethod = (typeof SPLIT_METHODS)[number];
export const SPLIT_METHOD_LABELS: Record<SplitMethod, string> = {
  EQUAL: 'Split equally',
  CUSTOM: 'Custom amounts',
  PERCENTAGE: 'By percentage',
};

export const SETTLEMENT_STATUSES = ['OPEN', 'SETTLED'] as const;
export type SettlementStatus = (typeof SETTLEMENT_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  'MATCH_PROPOSAL',
  'MATCH_ACCEPTED',
  'MATCH_REJECTED',
  'MATCH_EXPIRED',
  'MATCH_MUTUAL',
  'MATCH_ENDED',
  'NEW_MESSAGE',
  'TRIP_INVITATION',
  'TRIP_UPDATE',
  'ITINERARY_UPDATE',
  'EXPENSE_UPDATE',
  'SAFETY_ALERT',
  'ACCOUNT_ALERT',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const REPORT_TARGETS = ['USER', 'TRIP', 'MATCH', 'MESSAGE'] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];
export const REPORT_REASONS = [
  'HARASSMENT',
  'SPAM_OR_SCAM',
  'FAKE_PROFILE',
  'INAPPROPRIATE_CONTENT',
  'SAFETY_CONCERN',
  'MONEY_REQUEST',
  'OTHER',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  HARASSMENT: 'Harassment or abuse',
  SPAM_OR_SCAM: 'Spam or scam',
  FAKE_PROFILE: 'Fake or misleading profile',
  INAPPROPRIATE_CONTENT: 'Inappropriate content',
  SAFETY_CONCERN: 'Safety concern',
  MONEY_REQUEST: 'Asked for money or financial details',
  OTHER: 'Something else',
};
export const REPORT_STATUSES = ['PENDING', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const USER_ROLES = ['USER', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const ACCOUNT_STATUSES = ['ACTIVE', 'SUSPENDED', 'BANNED', 'PENDING_DELETION', 'DELETED'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const PROFILE_VISIBILITIES = ['PUBLIC', 'MEMBERS', 'MATCHES_ONLY'] as const;
export type ProfileVisibility = (typeof PROFILE_VISIBILITIES)[number];
export const PROFILE_VISIBILITY_LABELS: Record<ProfileVisibility, string> = {
  PUBLIC: 'Any signed-in traveller',
  MEMBERS: 'Only people I share a trip or match with',
  MATCHES_ONLY: 'Only my mutual matches',
};

/** Supported currencies and the number of minor-unit decimal places each uses. */
export const CURRENCIES = {
  INR: { name: 'Indian Rupee', decimals: 2 },
  USD: { name: 'US Dollar', decimals: 2 },
  EUR: { name: 'Euro', decimals: 2 },
  GBP: { name: 'British Pound', decimals: 2 },
  AED: { name: 'UAE Dirham', decimals: 2 },
  SGD: { name: 'Singapore Dollar', decimals: 2 },
  THB: { name: 'Thai Baht', decimals: 2 },
  JPY: { name: 'Japanese Yen', decimals: 0 },
  AUD: { name: 'Australian Dollar', decimals: 2 },
  IDR: { name: 'Indonesian Rupiah', decimals: 2 },
  LKR: { name: 'Sri Lankan Rupee', decimals: 2 },
  NPR: { name: 'Nepalese Rupee', decimals: 2 },
} as const;
export type CurrencyCode = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as [CurrencyCode, ...CurrencyCode[]];
export const DEFAULT_CURRENCY: CurrencyCode = 'INR';
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_LOCALE = 'en-IN';

export const LANGUAGES = [
  'English',
  'Hindi',
  'Bengali',
  'Marathi',
  'Tamil',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Gujarati',
  'Punjabi',
  'Urdu',
  'Odia',
  'Assamese',
  'Nepali',
  'French',
  'Spanish',
  'German',
  'Japanese',
  'Mandarin',
  'Arabic',
] as const;

export const LIMITS = {
  minAge: 18,
  passwordMin: 8,
  passwordMax: 128,
  bioMax: 500,
  messageMax: 2000,
  maxInterests: 10,
  maxTravelers: 20,
  maxTripDays: 365,
  avatarMaxBytes: 2 * 1024 * 1024,
} as const;

export const CSRF_HEADER = 'x-csrf-token';
