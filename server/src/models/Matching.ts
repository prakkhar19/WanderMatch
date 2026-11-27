import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import {
  ACCOMMODATIONS,
  CURRENCY_CODES,
  DECISIONS,
  INTERESTS,
  MATCH_REQUEST_STATUSES,
  MATCH_STATUSES,
  TRAVEL_STYLES,
} from '@wandermatch/shared';

const matchRequestSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    /** Every request belongs to a concrete trip proposal owned by the same user. */
    trip: { type: Schema.Types.ObjectId, ref: 'Trip', required: true },
    destination: { type: String, required: true },
    country: { type: String, required: true },
    destinationKey: { type: String, required: true },
    destinationRef: { type: Schema.Types.ObjectId, ref: 'Destination', default: null },
    regionKey: { type: String, default: null },
    location: { type: { lat: Number, lng: Number }, default: null, _id: false },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    budgetMinMinor: { type: Number, required: true },
    budgetMaxMinor: { type: Number, required: true },
    currency: { type: String, enum: CURRENCY_CODES, required: true },
    interests: { type: [{ type: String, enum: INTERESTS }], default: [] },
    travelStyle: { type: String, enum: TRAVEL_STYLES, required: true },
    accommodation: { type: String, enum: ACCOMMODATIONS, default: 'any' },
    note: { type: String, default: '', maxlength: 300 },
    minOverlapDays: { type: Number, default: 2, min: 1 },
    discoverable: { type: Boolean, default: true },
    status: { type: String, enum: MATCH_REQUEST_STATUSES, default: 'SEARCHING' },
    /** True while status is SEARCHING / PROPOSED / MATCHED. Drives the unique index below. */
    open: { type: Boolean, default: true },
    activeMatch: { type: Schema.Types.ObjectId, ref: 'Match', default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
// Candidate search: open searching requests for a destination/region within a date window.
matchRequestSchema.index({ status: 1, destinationKey: 1, startDate: 1, endDate: 1 });
matchRequestSchema.index({ status: 1, regionKey: 1, startDate: 1, endDate: 1 });
matchRequestSchema.index({ user: 1, status: 1, createdAt: -1 });
matchRequestSchema.index({ status: 1, expiresAt: 1 });
// A trip can only back one open request at a time.
matchRequestSchema.index({ trip: 1 }, { unique: true, partialFilterExpression: { open: true } });
export type MatchRequestDoc = HydratedDocument<InferSchemaType<typeof matchRequestSchema>>;
export const MatchRequest = model('MatchRequest', matchRequestSchema);

const participantSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    request: { type: Schema.Types.ObjectId, ref: 'MatchRequest', required: true },
    decision: { type: String, enum: DECISIONS, default: 'PENDING' },
    decidedAt: { type: Date, default: null },
  },
  { _id: false },
);

const matchSchema = new Schema(
  {
    /** Sorted request ids joined with ":" — canonical identity of the pairing. */
    pairKey: { type: String, required: true },
    /** Sorted user ids joined with ":" — used for cooldowns, blocks and duplicate prevention. */
    userPairKey: { type: String, required: true },
    participants: { type: [participantSchema], required: true },
    score: { type: Number, required: true, min: 0, max: 100 },
    breakdown: { type: Schema.Types.Mixed, required: true },
    explanations: { type: [String], default: [] },
    overlapDays: { type: Number, default: 0 },
    sharedInterests: { type: [String], default: [] },
    status: { type: String, enum: MATCH_STATUSES, default: 'PENDING_ACCEPTANCE' },
    /** True while the match occupies the pair's single active slot. Cleared on any terminal state. */
    active: { type: Boolean, default: true },
    expiresAt: { type: Date, required: true },
    sharedTrip: { type: Schema.Types.ObjectId, ref: 'Trip', default: null },
    closedReason: { type: String, default: null },
    closedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    lastMessageAt: { type: Date, default: null },
    history: {
      type: [
        new Schema(
          { status: String, at: Date, note: String, by: { type: Schema.Types.ObjectId, default: null } },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  { timestamps: true },
);
// Database-level guarantee: at most one ACTIVE match per request pair and per user pair.
matchSchema.index({ pairKey: 1 }, { unique: true, partialFilterExpression: { active: true } });
matchSchema.index({ userPairKey: 1 }, { unique: true, partialFilterExpression: { active: true } });
matchSchema.index({ userPairKey: 1, status: 1, updatedAt: -1 });
matchSchema.index({ 'participants.user': 1, status: 1, updatedAt: -1 });
matchSchema.index({ 'participants.request': 1, active: 1 });
matchSchema.index({ status: 1, expiresAt: 1 });
export type MatchDoc = HydratedDocument<InferSchemaType<typeof matchSchema>>;
export const Match = model('Match', matchSchema);
