import type { TravelStyle } from '@wandermatch/shared';
import { env } from './env';

/** All tunable matching parameters live here. Weights must sum to 1. */
export interface MatchingConfig {
  weights: { destination: number; dates: number; interests: number; budget: number; travelStyle: number };
  /** Credit for a "nearby" destination (same curated region or within nearbyKm). */
  nearbyDestinationScore: number;
  nearbyKm: number;
  /** Budget ranges further apart than this fraction of their mean midpoint score 0. */
  budgetGapTolerance: number;
  /** Compatibility for style pairs not listed in the matrix. */
  defaultStyleScore: number;
  /** Minimum 0–100 score required before a proposal is created. */
  minScore: number;
  proposalExpiryHours: number;
  rematchCooldownDays: number;
}

export const matchingConfig: MatchingConfig = {
  weights: { destination: 0.3, dates: 0.25, interests: 0.25, budget: 0.15, travelStyle: 0.05 },
  nearbyDestinationScore: 0.6,
  nearbyKm: 150,
  budgetGapTolerance: 0.5,
  defaultStyleScore: 0.4,
  minScore: env.MATCH_MIN_SCORE,
  proposalExpiryHours: env.MATCH_EXPIRY_HOURS,
  rematchCooldownDays: env.MATCH_COOLDOWN_DAYS,
};

type Pair = [TravelStyle, TravelStyle, number];
/** Symmetric compatibility matrix (identical styles always score 1). */
const STYLE_PAIRS: Pair[] = [
  ['budget-backpacker', 'adventure-seeker', 0.8],
  ['budget-backpacker', 'nature-lover', 0.7],
  ['budget-backpacker', 'road-trip-enthusiast', 0.7],
  ['budget-backpacker', 'cultural-explorer', 0.6],
  ['budget-backpacker', 'digital-nomad', 0.6],
  ['budget-backpacker', 'relaxed-explorer', 0.4],
  ['budget-backpacker', 'luxury-traveler', 0.1],
  ['adventure-seeker', 'nature-lover', 0.8],
  ['adventure-seeker', 'road-trip-enthusiast', 0.8],
  ['adventure-seeker', 'cultural-explorer', 0.5],
  ['adventure-seeker', 'digital-nomad', 0.4],
  ['adventure-seeker', 'relaxed-explorer', 0.3],
  ['adventure-seeker', 'luxury-traveler', 0.3],
  ['relaxed-explorer', 'luxury-traveler', 0.7],
  ['relaxed-explorer', 'cultural-explorer', 0.8],
  ['relaxed-explorer', 'nature-lover', 0.7],
  ['relaxed-explorer', 'digital-nomad', 0.6],
  ['relaxed-explorer', 'road-trip-enthusiast', 0.5],
  ['luxury-traveler', 'cultural-explorer', 0.6],
  ['luxury-traveler', 'digital-nomad', 0.4],
  ['luxury-traveler', 'nature-lover', 0.4],
  ['luxury-traveler', 'road-trip-enthusiast', 0.3],
  ['cultural-explorer', 'digital-nomad', 0.6],
  ['cultural-explorer', 'nature-lover', 0.6],
  ['cultural-explorer', 'road-trip-enthusiast', 0.5],
  ['digital-nomad', 'nature-lover', 0.5],
  ['digital-nomad', 'road-trip-enthusiast', 0.5],
  ['road-trip-enthusiast', 'nature-lover', 0.8],
];

export const styleMatrix: Map<string, number> = new Map(
  STYLE_PAIRS.flatMap(([a, b, s]) => [
    [`${a}|${b}`, s],
    [`${b}|${a}`, s],
  ]),
);
