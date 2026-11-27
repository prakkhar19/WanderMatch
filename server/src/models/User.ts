import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import {
  ACCOMMODATIONS,
  ACCOUNT_STATUSES,
  ADVENTURE_LEVELS,
  CURRENCY_CODES,
  DEFAULT_CURRENCY,
  DEFAULT_TIMEZONE,
  FOOD_PREFERENCES,
  INTERESTS,
  PROFILE_VISIBILITIES,
  TRAVEL_STYLES,
  TRIP_DURATIONS,
  USER_ROLES,
} from '@wandermatch/shared';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    /** Never selected by default and never serialised. */
    passwordHash: { type: String, required: true, select: false },
    dateOfBirth: { type: Date, required: true },
    avatarUrl: { type: String, default: null },
    emailVerified: { type: Boolean, default: false },
    role: { type: String, enum: USER_ROLES, default: 'USER' },
    status: { type: String, enum: ACCOUNT_STATUSES, default: 'ACTIVE', index: true },
    statusReason: { type: String, default: '' },
    onboardingCompleted: { type: Boolean, default: false },
    termsAcceptedAt: { type: Date, required: true },
    profile: {
      bio: { type: String, default: '', maxlength: 500 },
      city: { type: String, default: '', maxlength: 80 },
      country: { type: String, default: '', maxlength: 80 },
      languages: { type: [String], default: [] },
      interests: { type: [{ type: String, enum: INTERESTS }], default: [] },
      preferredDestinations: { type: [String], default: [] },
      travelStyle: { type: String, enum: [...TRAVEL_STYLES, null], default: null },
      budgetMinMinor: { type: Number, default: null },
      budgetMaxMinor: { type: Number, default: null },
      tripDuration: { type: String, enum: [...TRIP_DURATIONS, null], default: null },
      accommodation: { type: String, enum: [...ACCOMMODATIONS, null], default: null },
      foodPreference: { type: String, enum: [...FOOD_PREFERENCES, null], default: null },
      adventureLevel: { type: String, enum: [...ADVENTURE_LEVELS, null], default: null },
    },
    privacy: {
      profileVisibility: { type: String, enum: PROFILE_VISIBILITIES, default: 'PUBLIC' },
      showAge: { type: Boolean, default: true },
      showCity: { type: Boolean, default: true },
      discoverable: { type: Boolean, default: true },
    },
    notificationPrefs: {
      emailMatches: { type: Boolean, default: true },
      emailMessages: { type: Boolean, default: false },
      emailTripUpdates: { type: Boolean, default: true },
      inAppMessages: { type: Boolean, default: true },
      inAppTripUpdates: { type: Boolean, default: true },
    },
    settings: {
      currency: { type: String, enum: CURRENCY_CODES, default: DEFAULT_CURRENCY },
      timezone: { type: String, default: DEFAULT_TIMEZONE },
    },
    lastActiveAt: { type: Date, default: null },
    deletion: {
      requestedAt: { type: Date, default: null },
      reason: { type: String, default: '' },
      anonymizedAt: { type: Date, default: null },
    },
  },
  { timestamps: true },
);
userSchema.index({ createdAt: -1 });
userSchema.index({ lastActiveAt: -1 });
userSchema.index({ 'deletion.requestedAt': 1 }, { sparse: true });

export type UserAttrs = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<UserAttrs>;
export const User = model('User', userSchema);
