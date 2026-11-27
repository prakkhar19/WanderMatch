import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import {
  ACCOMMODATIONS,
  CURRENCY_CODES,
  INTERESTS,
  MEMBERSHIP_STATUSES,
  MEMBER_ROLES,
  TRAVEL_STYLES,
  TRIP_STATUSES,
  TRIP_TYPES,
  TRIP_VISIBILITIES,
} from '@wandermatch/shared';

const tripSchema = new Schema(
  {
    creator: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, default: '', maxlength: 2000 },
    destination: { type: String, required: true, trim: true, maxlength: 80 },
    country: { type: String, required: true, trim: true, maxlength: 80 },
    destinationKey: { type: String, required: true },
    destinationRef: { type: Schema.Types.ObjectId, ref: 'Destination', default: null },
    imageUrl: { type: String, default: null },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    budgetMinor: { type: Number, default: null },
    currency: { type: String, enum: CURRENCY_CODES, default: 'INR' },
    maxTravelers: { type: Number, default: 1, min: 1 },
    memberCount: { type: Number, default: 1, min: 0 },
    type: { type: String, enum: TRIP_TYPES, default: 'SOLO' },
    status: { type: String, enum: TRIP_STATUSES, default: 'OPEN' },
    visibility: { type: String, enum: TRIP_VISIBILITIES, default: 'PRIVATE' },
    travelStyle: { type: String, enum: [...TRAVEL_STYLES, null], default: null },
    interests: { type: [{ type: String, enum: INTERESTS }], default: [] },
    accommodation: { type: String, enum: [...ACCOMMODATIONS, null], default: null },
    /** Set for the shared trip created when an Unknown Duo match becomes mutual. */
    match: { type: Schema.Types.ObjectId, ref: 'Match', default: null },
    moderation: {
      hidden: { type: Boolean, default: false },
      reason: { type: String, default: '' },
    },
  },
  { timestamps: true },
);
tripSchema.index({ creator: 1, startDate: -1 });
// Public discovery: visibility + status + date window, then narrowed by the fields below.
tripSchema.index({ visibility: 1, status: 1, 'moderation.hidden': 1, startDate: 1 });
tripSchema.index({ destinationKey: 1 });
tripSchema.index({ country: 1 });
tripSchema.index({ interests: 1 });
export type TripDoc = HydratedDocument<InferSchemaType<typeof tripSchema>>;
export const Trip = model('Trip', tripSchema);

const membershipSchema = new Schema(
  {
    trip: { type: Schema.Types.ObjectId, ref: 'Trip', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: MEMBER_ROLES, default: 'MEMBER' },
    status: { type: String, enum: MEMBERSHIP_STATUSES, default: 'ACTIVE' },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    joinedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
membershipSchema.index({ trip: 1, user: 1 }, { unique: true });
membershipSchema.index({ user: 1, status: 1 });
export type MembershipDoc = HydratedDocument<InferSchemaType<typeof membershipSchema>>;
export const TripMembership = model('TripMembership', membershipSchema);

const savedItemSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ['TRIP', 'DESTINATION'], required: true },
    itemId: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true },
);
savedItemSchema.index({ user: 1, kind: 1, itemId: 1 }, { unique: true });
export const SavedItem = model('SavedItem', savedItemSchema);

/** Append-only history of what changed on a trip (trip, itinerary and expense audit trail). */
const tripActivitySchema = new Schema(
  {
    trip: { type: Schema.Types.ObjectId, ref: 'Trip', required: true },
    actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    area: { type: String, enum: ['TRIP', 'MEMBERS', 'ITINERARY', 'EXPENSES'], required: true },
    action: { type: String, required: true },
    summary: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
tripActivitySchema.index({ trip: 1, area: 1, createdAt: -1 });
export const TripActivity = model('TripActivity', tripActivitySchema);
