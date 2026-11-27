import { z } from 'zod';
import {
  ACCOMMODATIONS,
  ADVENTURE_LEVELS,
  CURRENCY_CODES,
  EXPENSE_CATEGORIES,
  FOOD_PREFERENCES,
  INTERESTS,
  ITINERARY_CATEGORIES,
  LIMITS,
  PROFILE_VISIBILITIES,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGETS,
  SPLIT_METHODS,
  TRAVEL_STYLES,
  TRIP_DURATIONS,
  TRIP_STATUSES,
  TRIP_TYPES,
  TRIP_VISIBILITIES,
} from '../constants';
import { ISO_DATE_RE, ageOn, inclusiveDays, parseISODate } from '../utils/dates';

/* ------------------------------------------------------------------ common */

export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
const MAX_MINOR = 100_000_000_000; // keeps integer split maths inside Number.MAX_SAFE_INTEGER

export const isoDate = z
  .string()
  .regex(ISO_DATE_RE, 'Use the format YYYY-MM-DD')
  .refine((v) => !Number.isNaN(parseISODate(v).getTime()), 'Invalid date');

export const currencyCode = z.enum(CURRENCY_CODES);
export const minorAmount = z.number().int('Amount must be a whole number of minor units').min(0).max(MAX_MINOR);
const text = (max: number) => z.string().trim().max(max);
const requiredText = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, min === 1 ? `${label} is required` : `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const idParam = z.object({ id: objectId });

/* -------------------------------------------------------------------- auth */

export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254)
  .email('Enter a valid email address');

export const passwordField = z
  .string()
  .min(LIMITS.passwordMin, `Password must be at least ${LIMITS.passwordMin} characters`)
  .max(LIMITS.passwordMax, `Password must be at most ${LIMITS.passwordMax} characters`)
  .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), 'Password must include at least one letter and one number');

export const dateOfBirthField = isoDate
  .refine((v) => parseISODate(v).getTime() < Date.now(), 'Date of birth must be in the past')
  .refine(
    (v) => ageOn(parseISODate(v)) >= LIMITS.minAge,
    `You must be at least ${LIMITS.minAge} years old to use WanderMatch`,
  )
  .refine((v) => ageOn(parseISODate(v)) <= 120, 'Enter a valid date of birth');

export const registerSchema = z.object({
  name: requiredText(2, 80, 'Name'),
  email: emailField,
  password: passwordField,
  dateOfBirth: dateOfBirthField,
  acceptTerms: z.literal(true, { message: 'You must accept the Terms and Privacy Policy' }),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Password is required').max(LIMITS.passwordMax),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email: emailField });
export const tokenSchema = z.object({ token: z.string().min(20).max(200) });
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), password: passwordField });
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required').max(LIMITS.passwordMax),
  newPassword: passwordField,
});
export const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Password is required').max(LIMITS.passwordMax),
  reason: text(500).optional(),
});

/* ----------------------------------------------------------------- profile */

export const interestsField = z
  .array(z.enum(INTERESTS))
  .max(LIMITS.maxInterests, `Choose up to ${LIMITS.maxInterests} interests`)
  .transform((v) => [...new Set(v)]);

export const profileUpdateSchema = z
  .object({
    name: requiredText(2, 80, 'Name'),
    bio: text(LIMITS.bioMax),
    city: text(80),
    country: text(80),
    languages: z.array(requiredText(2, 40, 'Language')).max(10),
    interests: interestsField,
    preferredDestinations: z.array(requiredText(2, 80, 'Destination')).max(10),
    travelStyle: z.enum(TRAVEL_STYLES).nullable(),
    budgetMinMinor: minorAmount.nullable(),
    budgetMaxMinor: minorAmount.nullable(),
    currency: currencyCode,
    tripDuration: z.enum(TRIP_DURATIONS).nullable(),
    accommodation: z.enum(ACCOMMODATIONS).nullable(),
    foodPreference: z.enum(FOOD_PREFERENCES).nullable(),
    adventureLevel: z.enum(ADVENTURE_LEVELS).nullable(),
    completeOnboarding: z.boolean(),
  })
  .partial()
  .refine((v) => v.budgetMinMinor == null || v.budgetMaxMinor == null || v.budgetMinMinor <= v.budgetMaxMinor, {
    message: 'Minimum budget cannot be more than the maximum',
    path: ['budgetMaxMinor'],
  });
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

export const settingsSchema = z
  .object({
    privacy: z
      .object({
        profileVisibility: z.enum(PROFILE_VISIBILITIES),
        showAge: z.boolean(),
        showCity: z.boolean(),
        discoverable: z.boolean(),
      })
      .partial(),
    notificationPrefs: z
      .object({
        emailMatches: z.boolean(),
        emailMessages: z.boolean(),
        emailTripUpdates: z.boolean(),
        inAppMessages: z.boolean(),
        inAppTripUpdates: z.boolean(),
      })
      .partial(),
    currency: currencyCode,
    timezone: z
      .string()
      .max(60)
      .refine((tz) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: tz });
          return true;
        } catch {
          return false;
        }
      }, 'Unknown timezone'),
  })
  .partial();
export type SettingsInput = z.infer<typeof settingsSchema>;

/* ------------------------------------------------------------------- trips */

const dateRangeCheck = (v: { startDate?: string; endDate?: string }, ctx: z.RefinementCtx) => {
  if (!v.startDate || !v.endDate) return;
  const days = inclusiveDays(parseISODate(v.startDate), parseISODate(v.endDate));
  if (days < 1)
    ctx.addIssue({ code: 'custom', message: 'End date cannot be before the start date', path: ['endDate'] });
  else if (days > LIMITS.maxTripDays)
    ctx.addIssue({
      code: 'custom',
      message: `Trips can be at most ${LIMITS.maxTripDays} days long`,
      path: ['endDate'],
    });
};

const tripFields = {
  title: requiredText(3, 100, 'Title'),
  description: text(2000).default(''),
  destination: requiredText(2, 80, 'Destination'),
  country: requiredText(2, 80, 'Country'),
  destinationId: objectId.nullable().optional(),
  startDate: isoDate,
  endDate: isoDate,
  budgetMinor: minorAmount.nullable().default(null),
  currency: currencyCode.default('INR'),
  maxTravelers: z.number().int().min(1).max(LIMITS.maxTravelers).default(1),
  type: z.enum(TRIP_TYPES).default('SOLO'),
  travelStyle: z.enum(TRAVEL_STYLES).nullable().default(null),
  interests: interestsField.default([]),
  accommodation: z.enum(ACCOMMODATIONS).nullable().default(null),
  visibility: z.enum(TRIP_VISIBILITIES).default('PRIVATE'),
};

export const tripCreateSchema = z
  .object({ ...tripFields, status: z.enum(['DRAFT', 'OPEN']).default('OPEN') })
  .superRefine(dateRangeCheck)
  .superRefine((v, ctx) => {
    if (v.type === 'SOLO' && v.maxTravelers !== 1)
      ctx.addIssue({ code: 'custom', message: 'Solo trips have exactly one traveller', path: ['maxTravelers'] });
    if (v.type === 'GROUP' && v.maxTravelers < 2)
      ctx.addIssue({
        code: 'custom',
        message: 'Group trips need room for at least two travellers',
        path: ['maxTravelers'],
      });
    if (v.type === 'UNKNOWN_DUO' && v.maxTravelers !== 2)
      ctx.addIssue({
        code: 'custom',
        message: 'Unknown Duo trips are for exactly two travellers',
        path: ['maxTravelers'],
      });
  });
export type TripCreateInput = z.infer<typeof tripCreateSchema>;

export const tripUpdateSchema = z
  .object({
    title: tripFields.title,
    description: text(2000),
    destination: tripFields.destination,
    country: tripFields.country,
    destinationId: objectId.nullable(),
    startDate: isoDate,
    endDate: isoDate,
    budgetMinor: minorAmount.nullable(),
    currency: currencyCode,
    maxTravelers: z.number().int().min(1).max(LIMITS.maxTravelers),
    travelStyle: z.enum(TRAVEL_STYLES).nullable(),
    interests: interestsField,
    accommodation: z.enum(ACCOMMODATIONS).nullable(),
    visibility: z.enum(TRIP_VISIBILITIES),
    status: z.enum(TRIP_STATUSES),
  })
  .partial()
  .superRefine(dateRangeCheck);
export type TripUpdateInput = z.infer<typeof tripUpdateSchema>;

export const tripInviteSchema = z.object({ email: emailField });
export const invitationResponseSchema = z.object({ accept: z.boolean() });

const csvEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .string()
    .max(400)
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.enum(values)).max(20));

export const tripDiscoveryQuery = paginationQuery.extend({
  q: text(80).optional(),
  country: text(80).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  budgetMaxMinor: z.coerce.number().int().min(0).max(MAX_MINOR).optional(),
  currency: currencyCode.optional(),
  style: z.enum(TRAVEL_STYLES).optional(),
  interests: csvEnum(INTERESTS).optional(),
  type: z.enum(TRIP_TYPES).optional(),
  groupSize: z.coerce.number().int().min(1).max(LIMITS.maxTravelers).optional(),
});

export const myTripsQuery = paginationQuery.extend({
  status: z.enum(TRIP_STATUSES).optional(),
  type: z.enum(TRIP_TYPES).optional(),
});

export const destinationQuery = paginationQuery.extend({
  q: text(80).optional(),
  country: text(80).optional(),
  interests: csvEnum(INTERESTS).optional(),
  popular: z.enum(['true', 'false']).optional(),
});

export const savedItemSchema = z.object({ kind: z.enum(['TRIP', 'DESTINATION']), itemId: objectId });

/* ---------------------------------------------------------------- matching */

export const matchRequestCreateSchema = z
  .object({
    /** Reuse one of the caller's own trips as the proposal; otherwise a trip is created. */
    tripId: objectId.optional(),
    destination: requiredText(2, 80, 'Destination'),
    country: requiredText(2, 80, 'Country'),
    destinationId: objectId.nullable().optional(),
    startDate: isoDate,
    endDate: isoDate,
    budgetMinMinor: minorAmount,
    budgetMaxMinor: minorAmount,
    currency: currencyCode.default('INR'),
    interests: interestsField.refine(
      (v) => v.length >= 1,
      'Pick at least one interest so we can find a compatible partner',
    ),
    travelStyle: z.enum(TRAVEL_STYLES),
    accommodation: z.enum(ACCOMMODATIONS).default('any'),
    note: text(300).default(''),
    minOverlapDays: z.number().int().min(1).max(30).default(2),
    discoverable: z.boolean().default(true),
    expiresInDays: z.number().int().min(1).max(90).default(30),
  })
  .superRefine(dateRangeCheck)
  .superRefine((v, ctx) => {
    if (v.budgetMinMinor > v.budgetMaxMinor)
      ctx.addIssue({
        code: 'custom',
        message: 'Minimum budget cannot be more than the maximum',
        path: ['budgetMaxMinor'],
      });
    if (v.startDate && parseISODate(v.endDate).getTime() < Date.now() - 86_400_000)
      ctx.addIssue({ code: 'custom', message: 'Trip dates must be in the future', path: ['endDate'] });
  });
export type MatchRequestCreateInput = z.infer<typeof matchRequestCreateSchema>;

export const matchDecisionSchema = z.object({ decision: z.enum(['ACCEPT', 'REJECT']) });
export const matchListQuery = paginationQuery.extend({
  scope: z.enum(['active', 'history', 'all']).default('all'),
});

/* -------------------------------------------------------------------- chat */

export const messageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(LIMITS.messageMax, `Messages can be at most ${LIMITS.messageMax} characters`),
});
export const messageHistoryQuery = z.object({
  before: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

/* --------------------------------------------------------------- itinerary */

const timeField = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM')
  .nullable();

const activityFields = {
  day: z.number().int().min(1, 'Day must be 1 or later').max(LIMITS.maxTripDays),
  title: requiredText(2, 120, 'Title'),
  category: z.enum(ITINERARY_CATEGORIES).default('OTHER'),
  startTime: timeField.default(null),
  endTime: timeField.default(null),
  location: text(160).default(''),
  notes: text(1000).default(''),
  estimatedCostMinor: minorAmount.nullable().default(null),
};
const timeOrder = (v: { startTime?: string | null; endTime?: string | null }, ctx: z.RefinementCtx) => {
  if (v.startTime && v.endTime && v.endTime < v.startTime)
    ctx.addIssue({ code: 'custom', message: 'End time cannot be before the start time', path: ['endTime'] });
};
export const activityCreateSchema = z.object(activityFields).superRefine(timeOrder);
export type ActivityCreateInput = z.infer<typeof activityCreateSchema>;
export const activityUpdateSchema = z
  .object({
    day: activityFields.day,
    title: activityFields.title,
    category: z.enum(ITINERARY_CATEGORIES),
    startTime: timeField,
    endTime: timeField,
    location: text(160),
    notes: text(1000),
    estimatedCostMinor: minorAmount.nullable(),
  })
  .partial()
  .extend({
    /** Version the client last saw — used to detect conflicting edits. */
    version: z.number().int().min(0),
  })
  .superRefine(timeOrder);
export const activityReorderSchema = z.object({
  day: activityFields.day,
  orderedIds: z.array(objectId).min(1).max(200),
});

/* ---------------------------------------------------------------- expenses */

export const expenseInputSchema = z
  .object({
    description: requiredText(2, 140, 'Description'),
    category: z.enum(EXPENSE_CATEGORIES).default('OTHER'),
    amountMinor: z
      .number()
      .int('Amount must be a whole number of minor units')
      .min(1, 'Amount must be greater than zero')
      .max(MAX_MINOR),
    currency: currencyCode,
    date: isoDate,
    payer: objectId,
    participants: z.array(objectId).min(1, 'Choose at least one participant').max(LIMITS.maxTravelers),
    splitMethod: z.enum(SPLIT_METHODS).default('EQUAL'),
    customAmounts: z.record(objectId, minorAmount).optional(),
    percentages: z.record(objectId, z.number().min(0).max(100)).optional(),
    notes: text(500).default(''),
  })
  .superRefine((v, ctx) => {
    if (new Set(v.participants).size !== v.participants.length)
      ctx.addIssue({ code: 'custom', message: 'Participants must be unique', path: ['participants'] });
    if (v.splitMethod === 'CUSTOM' && !v.customAmounts)
      ctx.addIssue({
        code: 'custom',
        message: 'Custom amounts are required for a custom split',
        path: ['customAmounts'],
      });
    if (v.splitMethod === 'PERCENTAGE' && !v.percentages)
      ctx.addIssue({
        code: 'custom',
        message: 'Percentages are required for a percentage split',
        path: ['percentages'],
      });
  });
export type ExpenseInput = z.infer<typeof expenseInputSchema>;

export const expenseSettleSchema = z.object({ settled: z.boolean() });
export const settlementInputSchema = z
  .object({
    from: objectId,
    to: objectId,
    amountMinor: z.number().int().min(1).max(MAX_MINOR),
    currency: currencyCode,
    note: text(200).default(''),
  })
  .refine((v) => v.from !== v.to, { message: 'Payer and receiver must be different people', path: ['to'] });

/* ------------------------------------------------------------------ safety */

export const reportCreateSchema = z.object({
  targetType: z.enum(REPORT_TARGETS),
  targetId: objectId,
  reason: z.enum(REPORT_REASONS),
  description: text(1000).default(''),
});
export type ReportCreateInput = z.infer<typeof reportCreateSchema>;

export const contactSchema = z.object({
  name: requiredText(2, 80, 'Name'),
  email: emailField,
  subject: requiredText(3, 120, 'Subject'),
  message: requiredText(10, 2000, 'Message'),
});

/* ------------------------------------------------------------------- admin */

export const adminUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'BANNED']),
  reason: requiredText(3, 500, 'Reason'),
});
export const adminReportUpdateSchema = z
  .object({
    status: z.enum(REPORT_STATUSES),
    assignToMe: z.boolean(),
    note: requiredText(2, 1000, 'Note'),
    resolution: text(1000),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export const adminTripModerationSchema = z.object({
  hidden: z.boolean(),
  reason: requiredText(3, 500, 'Reason'),
});
export const adminListQuery = paginationQuery.extend({
  q: text(80).optional(),
  status: z.string().max(40).optional(),
});
