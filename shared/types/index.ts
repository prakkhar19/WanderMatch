import type {
  Accommodation,
  AccountStatus,
  AdventureLevel,
  CurrencyCode,
  Decision,
  ExpenseCategory,
  FoodPreference,
  Interest,
  ItineraryCategory,
  MatchRequestStatus,
  MatchStatus,
  MemberRole,
  MembershipStatus,
  NotificationType,
  ProfileVisibility,
  ReportReason,
  ReportStatus,
  ReportTarget,
  SettlementStatus,
  SplitMethod,
  TravelStyle,
  TripDuration,
  TripStatus,
  TripType,
  TripVisibility,
  UserRole,
} from '../constants';

/** Envelope used by every API response. */
export interface ApiSuccess<T> {
  success: true;
  data: T;
  message: string;
  meta?: PageMeta;
}
export interface ApiFailure {
  success: false;
  message: string;
  code: string;
  errors?: { path: string; message: string }[];
}
export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  pages: number;
}
export interface Paginated<T> {
  items: T[];
  meta: PageMeta;
}

/** What other travellers may see. Never contains email, date of birth or exact location. */
export interface PublicUser {
  id: string;
  name: string;
  avatarUrl: string | null;
  bio?: string;
  city?: string;
  country?: string;
  age?: number;
  languages?: string[];
  interests?: Interest[];
  travelStyle?: TravelStyle | null;
  emailVerified?: boolean;
  memberSince?: string;
  /** True when the viewer may only see the minimal card. */
  limited?: boolean;
}

export interface Me {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  status: AccountStatus;
  dateOfBirth: string;
  avatarUrl: string | null;
  onboardingCompleted: boolean;
  profileCompletion: number;
  profile: {
    bio: string;
    city: string;
    country: string;
    languages: string[];
    interests: Interest[];
    preferredDestinations: string[];
    travelStyle: TravelStyle | null;
    budgetMinMinor: number | null;
    budgetMaxMinor: number | null;
    tripDuration: TripDuration | null;
    accommodation: Accommodation | null;
    foodPreference: FoodPreference | null;
    adventureLevel: AdventureLevel | null;
  };
  privacy: { profileVisibility: ProfileVisibility; showAge: boolean; showCity: boolean; discoverable: boolean };
  notificationPrefs: {
    emailMatches: boolean;
    emailMessages: boolean;
    emailTripUpdates: boolean;
    inAppMessages: boolean;
    inAppTripUpdates: boolean;
  };
  settings: { currency: CurrencyCode; timezone: string };
  createdAt: string;
}

export interface DestinationDTO {
  id: string;
  slug: string;
  name: string;
  country: string;
  region: string;
  tagline: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
  imageCredit: string;
  interests: Interest[];
  bestSeasons: string[];
  attractions: string[];
  activities: string[];
  safetyTips: string[];
  /** Curated ESTIMATES per person per day, in minor units of `budgetCurrency`. */
  estimatedDailyBudget: { budget: number; mid: number; premium: number };
  budgetCurrency: CurrencyCode;
  popular: boolean;
  saved?: boolean;
}

export interface TripMemberDTO {
  id: string;
  user: PublicUser;
  role: MemberRole;
  status: MembershipStatus;
  joinedAt: string | null;
}

export interface TripDTO {
  id: string;
  title: string;
  description: string;
  destination: string;
  country: string;
  destinationId: string | null;
  imageUrl: string | null;
  startDate: string;
  endDate: string;
  days: number;
  budgetMinor: number | null;
  currency: CurrencyCode;
  maxTravelers: number;
  memberCount: number;
  type: TripType;
  status: TripStatus;
  visibility: TripVisibility;
  travelStyle: TravelStyle | null;
  interests: Interest[];
  accommodation: Accommodation | null;
  creator: PublicUser;
  createdAt: string;
  updatedAt: string;
  saved?: boolean;
  /** Present only for members. */
  myRole?: MemberRole | null;
  myMembershipStatus?: MembershipStatus | null;
  members?: TripMemberDTO[];
  matchId?: string | null;
  hiddenByModeration?: boolean;
}

export interface TripActivityDTO {
  id: string;
  actor: PublicUser;
  action: string;
  summary: string;
  createdAt: string;
}

export interface FactorScore {
  /** 0–1, or null when the factor could not be evaluated (weights are renormalised). */
  score: number | null;
  weight: number;
  available: boolean;
}
export interface CompatibilityBreakdown {
  destination: FactorScore;
  dates: FactorScore;
  interests: FactorScore;
  budget: FactorScore;
  travelStyle: FactorScore;
}
export interface Compatibility {
  score: number;
  breakdown: CompatibilityBreakdown;
  explanations: string[];
  overlapDays: number;
  sharedInterests: Interest[];
}

export interface MatchRequestDTO {
  id: string;
  tripId: string;
  destination: string;
  country: string;
  startDate: string;
  endDate: string;
  days: number;
  budgetMinMinor: number;
  budgetMaxMinor: number;
  currency: CurrencyCode;
  interests: Interest[];
  travelStyle: TravelStyle;
  accommodation: Accommodation;
  note: string;
  minOverlapDays: number;
  discoverable: boolean;
  status: MatchRequestStatus;
  expiresAt: string;
  createdAt: string;
  activeMatchId: string | null;
}

/** The approved, privacy-safe view of someone else's request. */
export interface CandidateDTO {
  requestId: string;
  traveller: PublicUser;
  destination: string;
  country: string;
  startDate: string;
  endDate: string;
  budgetMinMinor: number;
  budgetMaxMinor: number;
  currency: CurrencyCode;
  interests: Interest[];
  travelStyle: TravelStyle;
  accommodation: Accommodation;
  note: string;
  compatibility: Compatibility;
}

export interface MatchDTO {
  id: string;
  status: MatchStatus;
  myDecision: Decision;
  /** The other person's decision is only revealed once the proposal is closed. */
  partnerDecision: Decision | null;
  partnerHasDecided: boolean;
  partner: PublicUser;
  myRequest: MatchRequestDTO;
  partnerRequest: Omit<CandidateDTO, 'compatibility' | 'traveller'>;
  compatibility: Compatibility;
  chatUnlocked: boolean;
  sharedTripId: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  closedReason: string | null;
  history: { status: MatchStatus; at: string; note: string }[];
  unreadCount?: number;
}

export interface MessageDTO {
  id: string;
  matchId: string;
  senderId: string;
  content: string;
  createdAt: string;
  readAt: string | null;
}

export interface ConversationDTO {
  matchId: string;
  partner: PublicUser;
  destination: string;
  lastMessage: MessageDTO | null;
  unreadCount: number;
  active: boolean;
  partnerOnline: boolean;
}

export interface ActivityDTO {
  id: string;
  tripId: string;
  day: number;
  order: number;
  title: string;
  category: ItineraryCategory;
  startTime: string | null;
  endTime: string | null;
  location: string;
  notes: string;
  estimatedCostMinor: number | null;
  currency: CurrencyCode;
  createdBy: PublicUser;
  updatedBy: PublicUser | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseDTO {
  id: string;
  tripId: string;
  description: string;
  category: ExpenseCategory;
  amountMinor: number;
  currency: CurrencyCode;
  date: string;
  payer: PublicUser;
  participants: string[];
  splitMethod: SplitMethod;
  shares: { user: string; amountMinor: number; percentage?: number }[];
  notes: string;
  settlementStatus: SettlementStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SettlementDTO {
  id: string;
  from: string;
  to: string;
  amountMinor: number;
  currency: CurrencyCode;
  note: string;
  recordedBy: string;
  createdAt: string;
}

export interface CurrencySummary {
  currency: CurrencyCode;
  totalMinor: number;
  paid: Record<string, number>;
  owed: Record<string, number>;
  /** Positive = is owed money; negative = owes money. */
  balances: Record<string, number>;
  suggestedTransfers: { from: string; to: string; amountMinor: number }[];
}
export interface ExpenseSummaryDTO {
  members: PublicUser[];
  /** One block per currency — currencies are never combined. */
  currencies: CurrencySummary[];
  settlements: SettlementDTO[];
}

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

export interface ReportDTO {
  id: string;
  reporter: PublicUser & { email?: string };
  reportedUser: (PublicUser & { email?: string; status?: AccountStatus }) | null;
  targetType: ReportTarget;
  targetId: string;
  targetPreview: string;
  reason: ReportReason;
  description: string;
  status: ReportStatus;
  assignedTo: PublicUser | null;
  adminNotes: { author: string; note: string; at: string }[];
  resolution: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserDTO {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  status: AccountStatus;
  statusReason: string;
  city: string;
  country: string;
  lastActiveAt: string | null;
  createdAt: string;
  tripCount?: number;
  reportCount?: number;
}

export interface AdminOverviewDTO {
  users: number;
  activeUsers: number;
  trips: number;
  activeMatchRequests: number;
  successfulMatches: number;
  pendingReports: number;
  completedTrips: number;
  trends: { date: string; signups: number; trips: number; matches: number }[];
}

export interface AdminAnalyticsDTO {
  tripsByType: { key: string; count: number }[];
  tripsByStatus: { key: string; count: number }[];
  matchesByStatus: { key: string; count: number }[];
  topDestinations: { key: string; count: number }[];
  reportsByReason: { key: string; count: number }[];
  averageMatchScore: number | null;
  acceptanceRate: number | null;
}

export interface AuditLogDTO {
  id: string;
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface DashboardDTO {
  upcomingTrips: TripDTO[];
  counts: {
    trips: number;
    activeRequests: number;
    pendingProposals: number;
    mutualMatches: number;
    unreadNotifications: number;
    unreadMessages: number;
  };
  pendingInvitations: TripDTO[];
  recommendedDestinations: DestinationDTO[];
}

export interface AdminTripDTO {
  id: string;
  title: string;
  destination: string;
  country: string;
  type: TripType;
  status: TripStatus;
  visibility: TripVisibility;
  startDate: string;
  endDate: string;
  memberCount: number;
  maxTravelers: number;
  creator: { id: string; name: string; email: string };
  hidden: boolean;
  hiddenReason: string;
  createdAt: string;
}

export interface AdminMatchDTO {
  id: string;
  status: MatchStatus;
  score: number;
  destination: string;
  participants: { id: string; name: string; email: string; decision: Decision }[];
  explanations: string[];
  closedReason: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}
