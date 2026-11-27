import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { CURRENCY_CODES, INTERESTS } from '@wandermatch/shared';

const destinationSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true },
    /** normalizePlace(name, country) — the key matching uses for exact comparison. */
    key: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    country: { type: String, required: true, index: true },
    region: { type: String, required: true },
    /** Destinations sharing a regionKey are treated as "nearby" by the matching engine. */
    regionKey: { type: String, required: true, index: true },
    location: { lat: { type: Number, required: true }, lng: { type: Number, required: true } },
    tagline: { type: String, default: '' },
    description: { type: String, default: '' },
    imageUrl: { type: String, default: '' },
    imageAlt: { type: String, default: '' },
    imageCredit: { type: String, default: '' },
    interests: { type: [{ type: String, enum: INTERESTS }], default: [], index: true },
    bestSeasons: { type: [String], default: [] },
    attractions: { type: [String], default: [] },
    activities: { type: [String], default: [] },
    safetyTips: { type: [String], default: [] },
    estimatedDailyBudget: { budget: Number, mid: Number, premium: Number },
    budgetCurrency: { type: String, enum: CURRENCY_CODES, default: 'INR' },
    popular: { type: Boolean, default: false, index: true },
    searchText: { type: String, default: '', index: true },
  },
  { timestamps: true },
);
export type DestinationDoc = HydratedDocument<InferSchemaType<typeof destinationSchema>>;
export const Destination = model('Destination', destinationSchema);
