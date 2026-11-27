import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import {
  CURRENCY_CODES,
  EXPENSE_CATEGORIES,
  ITINERARY_CATEGORIES,
  SETTLEMENT_STATUSES,
  SPLIT_METHODS,
} from '@wandermatch/shared';

const messageSchema = new Schema(
  {
    match: { type: Schema.Types.ObjectId, ref: 'Match', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    content: { type: String, required: true, maxlength: 2000 },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
messageSchema.index({ match: 1, _id: -1 });
messageSchema.index({ match: 1, sender: 1, readAt: 1 });
export type MessageDoc = HydratedDocument<InferSchemaType<typeof messageSchema>>;
export const Message = model('Message', messageSchema);

const itineraryItemSchema = new Schema(
  {
    trip: { type: Schema.Types.ObjectId, ref: 'Trip', required: true },
    day: { type: Number, required: true, min: 1 },
    order: { type: Number, required: true, default: 0 },
    title: { type: String, required: true, maxlength: 120 },
    category: { type: String, enum: ITINERARY_CATEGORIES, default: 'OTHER' },
    startTime: { type: String, default: null },
    endTime: { type: String, default: null },
    location: { type: String, default: '' },
    notes: { type: String, default: '' },
    estimatedCostMinor: { type: Number, default: null },
    currency: { type: String, enum: CURRENCY_CODES, default: 'INR' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    /** Incremented on every content edit; clients must echo it back (optimistic concurrency). */
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);
itineraryItemSchema.index({ trip: 1, day: 1, order: 1 });
export type ItineraryItemDoc = HydratedDocument<InferSchemaType<typeof itineraryItemSchema>>;
export const ItineraryItem = model('ItineraryItem', itineraryItemSchema);

const expenseSchema = new Schema(
  {
    trip: { type: Schema.Types.ObjectId, ref: 'Trip', required: true },
    payer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    description: { type: String, required: true, maxlength: 140 },
    category: { type: String, enum: EXPENSE_CATEGORIES, default: 'OTHER' },
    /** Integer minor units (paise, cents). Never a float. */
    amountMinor: { type: Number, required: true, min: 1, validate: Number.isInteger },
    currency: { type: String, enum: CURRENCY_CODES, required: true },
    date: { type: Date, required: true },
    participants: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    splitMethod: { type: String, enum: SPLIT_METHODS, default: 'EQUAL' },
    shares: [
      new Schema(
        {
          user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          amountMinor: { type: Number, required: true, min: 0, validate: Number.isInteger },
          percentage: { type: Number, default: undefined },
        },
        { _id: false },
      ),
    ],
    notes: { type: String, default: '' },
    settlementStatus: { type: String, enum: SETTLEMENT_STATUSES, default: 'OPEN' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);
expenseSchema.index({ trip: 1, date: -1, _id: -1 });
export type ExpenseDoc = HydratedDocument<InferSchemaType<typeof expenseSchema>>;
export const Expense = model('Expense', expenseSchema);

/** A record that two people consider part of a balance squared up. No money moves through WanderMatch. */
const settlementSchema = new Schema(
  {
    trip: { type: Schema.Types.ObjectId, ref: 'Trip', required: true, index: true },
    from: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    to: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    amountMinor: { type: Number, required: true, min: 1, validate: Number.isInteger },
    currency: { type: String, enum: CURRENCY_CODES, required: true },
    note: { type: String, default: '' },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const Settlement = model('Settlement', settlementSchema);
