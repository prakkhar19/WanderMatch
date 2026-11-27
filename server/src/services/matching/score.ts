import {
  CURRENCIES,
  INTEREST_LABELS,
  inclusiveDays,
  overlapDays as rangeOverlapDays,
  type Compatibility,
  type CurrencyCode,
  type Interest,
  type TravelStyle,
} from '@wandermatch/shared';
import { matchingConfig, styleMatrix, type MatchingConfig } from '../../config/matching';

/**
 * Pure compatibility scoring. No database or network access happens here, so
 * every rule is unit-testable. Scores are 0–1 per factor and 0–100 overall.
 */

export interface Scorable {
  destinationKey: string;
  regionKey?: string | null;
  location?: { lat: number; lng: number } | null;
  startDate: Date;
  endDate: Date;
  minOverlapDays: number;
  budgetMinMinor: number;
  budgetMaxMinor: number;
  currency: CurrencyCode;
  interests: string[];
  travelStyle: TravelStyle;
}

/** Converts a minor-unit amount into a common base unit, or null if the currency has no known rate. */
export interface RateProvider {
  toBase(amountMinor: number, currency: CurrencyCode): number | null;
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/* -------------------------------------------------------------- destination */

export type DestinationKind = 'exact' | 'nearby' | 'none';

/**
 * Exact normalised match scores 1. Structured destinations in the same curated
 * region, or within `nearbyKm`, earn partial credit. Everything else scores 0
 * (and is not a candidate at all).
 */
export function scoreDestination(
  a: Scorable,
  b: Scorable,
  cfg: MatchingConfig = matchingConfig,
): { score: number; kind: DestinationKind } {
  if (a.destinationKey && a.destinationKey === b.destinationKey) return { score: 1, kind: 'exact' };
  const sameRegion = Boolean(a.regionKey && b.regionKey && a.regionKey === b.regionKey);
  const close = Boolean(a.location && b.location && haversineKm(a.location, b.location) <= cfg.nearbyKm);
  if (sameRegion || close) return { score: cfg.nearbyDestinationScore, kind: 'nearby' };
  return { score: 0, kind: 'none' };
}

/* -------------------------------------------------------------------- dates */

export interface DateResult {
  score: number;
  overlapDays: number;
  requiredDays: number;
  eligible: boolean;
}

/**
 * Real calendar overlap (inclusive days).
 *  - requiredDays is the stricter of the two travellers' minimums, capped at the
 *    shorter trip (you cannot overlap for longer than the shorter trip lasts).
 *  - Below the requirement the factor is 0 and the pair is ineligible, so
 *    "nearby" dates that barely touch never score well.
 *  - Otherwise score = 2·overlap / (durationA + durationB): the share of both
 *    trips actually spent together (1 only when the trips coincide).
 */
export function scoreDates(a: Scorable, b: Scorable): DateResult {
  const overlap = rangeOverlapDays(a.startDate, a.endDate, b.startDate, b.endDate);
  const durA = inclusiveDays(a.startDate, a.endDate);
  const durB = inclusiveDays(b.startDate, b.endDate);
  const requiredDays = Math.max(1, Math.min(Math.max(a.minOverlapDays, b.minOverlapDays), durA, durB));
  if (overlap < requiredDays) return { score: 0, overlapDays: overlap, requiredDays, eligible: false };
  return { score: Math.min(1, (2 * overlap) / (durA + durB)), overlapDays: overlap, requiredDays, eligible: true };
}

/* ---------------------------------------------------------------- interests */

/** Jaccard similarity J(A,B) = |A ∩ B| / |A ∪ B|. Two empty sets share nothing, so the result is 0. */
export function jaccard(a: readonly string[], b: readonly string[]): { score: number; shared: string[] } {
  const setA = new Set(a);
  const setB = new Set(b);
  const shared = [...setA].filter((x) => setB.has(x)).sort();
  const union = new Set([...setA, ...setB]).size;
  return { score: union === 0 ? 0 : shared.length / union, shared };
}

/* ------------------------------------------------------------------- budget */

export interface BudgetResult {
  score: number | null;
  available: boolean;
}

/**
 * Compares the two budget ranges in a common unit.
 *  - Same currency: compared directly, no rates needed.
 *  - Different currencies: both are converted through the rate provider; if a
 *    rate is missing the factor is reported as unavailable (never guessed) and
 *    the remaining weights are renormalised by the caller.
 *  - Overlapping ranges score 0.5–1 (share of the narrower range that overlaps).
 *  - Disjoint ranges decay linearly from 0.5 to 0 as the gap grows to
 *    `budgetGapTolerance` × the mean of the two midpoints.
 */
export function scoreBudget(
  a: Scorable,
  b: Scorable,
  rates: RateProvider,
  cfg: MatchingConfig = matchingConfig,
): BudgetResult {
  let a1: number | null;
  let a2: number | null;
  let b1: number | null;
  let b2: number | null;
  if (a.currency === b.currency) {
    [a1, a2, b1, b2] = [a.budgetMinMinor, a.budgetMaxMinor, b.budgetMinMinor, b.budgetMaxMinor];
  } else {
    a1 = rates.toBase(a.budgetMinMinor, a.currency);
    a2 = rates.toBase(a.budgetMaxMinor, a.currency);
    b1 = rates.toBase(b.budgetMinMinor, b.currency);
    b2 = rates.toBase(b.budgetMaxMinor, b.currency);
  }
  if (a1 == null || a2 == null || b1 == null || b2 == null) return { score: null, available: false };

  const overlap = Math.min(a2, b2) - Math.max(a1, b1);
  if (overlap >= 0) {
    const narrower = Math.min(a2 - a1, b2 - b1);
    return { score: narrower <= 0 ? 1 : Math.max(0.5, Math.min(1, overlap / narrower)), available: true };
  }
  const gap = -overlap;
  const tolerance = cfg.budgetGapTolerance * ((a1 + a2 + b1 + b2) / 4);
  if (tolerance <= 0) return { score: 0, available: true };
  return { score: Math.max(0, 0.5 * (1 - gap / tolerance)), available: true };
}

/* -------------------------------------------------------------------- style */

export function scoreStyle(a: TravelStyle, b: TravelStyle, cfg: MatchingConfig = matchingConfig): number {
  if (a === b) return 1;
  return styleMatrix.get(`${a}|${b}`) ?? cfg.defaultStyleScore;
}

/* ------------------------------------------------------------------ overall */

export interface CompatibilityResult extends Compatibility {
  /** False when the pair must not be proposed at all (wrong place or not enough shared days). */
  eligible: boolean;
  destinationKind: DestinationKind;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function computeCompatibility(
  a: Scorable,
  b: Scorable,
  rates: RateProvider,
  cfg: MatchingConfig = matchingConfig,
): CompatibilityResult {
  const destination = scoreDestination(a, b, cfg);
  const dates = scoreDates(a, b);
  const interests = jaccard(a.interests, b.interests);
  const budget = scoreBudget(a, b, rates, cfg);
  const style = scoreStyle(a.travelStyle, b.travelStyle, cfg);

  const w = cfg.weights;
  const factors = [
    { score: destination.score, weight: w.destination, available: true },
    { score: dates.score, weight: w.dates, available: true },
    { score: interests.score, weight: w.interests, available: true },
    { score: budget.score, weight: w.budget, available: budget.available },
    { score: style, weight: w.travelStyle, available: true },
  ];
  // Unavailable factors are dropped and the remaining weights rescaled to sum to 1.
  const usable = factors.filter((f) => f.available && f.score != null);
  const weightSum = usable.reduce((s, f) => s + f.weight, 0);
  const raw = weightSum > 0 ? usable.reduce((s, f) => s + (f.score as number) * f.weight, 0) / weightSum : 0;
  const score = Math.round(Math.min(1, Math.max(0, raw)) * 100);

  // Explanations only ever mention fields both travellers have agreed to show.
  const explanations: string[] = [];
  if (destination.kind === 'exact') explanations.push('Same destination');
  else if (destination.kind === 'nearby') explanations.push('Nearby destinations in the same region');
  if (dates.overlapDays > 0) explanations.push(`Dates overlap by ${plural(dates.overlapDays, 'day')}`);
  if (interests.shared.length > 0) {
    const names = interests.shared.slice(0, 4).map((i) => INTEREST_LABELS[i as Interest] ?? i);
    explanations.push(
      `${plural(interests.shared.length, 'shared interest')}: ${names.join(', ')}${interests.shared.length > 4 ? '…' : ''}`,
    );
  } else {
    explanations.push('No shared interests yet');
  }
  if (!budget.available) explanations.push('Budgets are in different currencies and could not be compared');
  else if ((budget.score as number) >= 0.75) explanations.push('Similar budget');
  else if ((budget.score as number) >= 0.4) explanations.push('Partly overlapping budgets');
  else explanations.push('Budgets differ noticeably');
  if (style === 1) explanations.push('Same travel style');
  else if (style >= 0.6) explanations.push('Compatible travel styles');
  else explanations.push('Different travel styles');

  const round = (n: number | null) => (n == null ? null : Math.round(n * 1000) / 1000);
  return {
    score,
    eligible: destination.kind !== 'none' && dates.eligible,
    destinationKind: destination.kind,
    overlapDays: dates.overlapDays,
    sharedInterests: interests.shared as Interest[],
    explanations,
    breakdown: {
      destination: { score: round(destination.score), weight: w.destination, available: true },
      dates: { score: round(dates.score), weight: w.dates, available: true },
      interests: { score: round(interests.score), weight: w.interests, available: true },
      budget: { score: round(budget.score), weight: w.budget, available: budget.available },
      travelStyle: { score: round(style), weight: w.travelStyle, available: true },
    },
  };
}

/* -------------------------------------------------------------------- rates */

/**
 * Static, approximate reference rates (units of each currency per 1 INR). They
 * exist ONLY so budgets in different currencies can be compared for matching —
 * they are never shown as prices and never used to convert expenses.
 * Override with EXCHANGE_RATES_JSON. A currency missing from the table makes
 * the budget factor "unavailable" rather than guessed.
 */
export const DEFAULT_RATES_PER_INR: Partial<Record<CurrencyCode, number>> = {
  INR: 1,
  USD: 0.012,
  EUR: 0.011,
  GBP: 0.0094,
  AED: 0.044,
  SGD: 0.016,
  THB: 0.41,
  JPY: 1.8,
  AUD: 0.018,
  IDR: 190,
  LKR: 3.6,
  NPR: 1.6,
};

export function createStaticRates(perInr: Partial<Record<string, number>>): RateProvider {
  return {
    toBase(amountMinor, currency) {
      const rate = perInr[currency];
      if (!rate || rate <= 0 || !Number.isFinite(rate)) return null;
      const major = amountMinor / 10 ** CURRENCIES[currency].decimals;
      return major / rate;
    },
  };
}

export function ratesFromEnv(json: string | undefined): RateProvider {
  if (!json) return createStaticRates(DEFAULT_RATES_PER_INR);
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    const table: Record<string, number> = { INR: 1 };
    for (const [k, v] of Object.entries(parsed)) if (typeof v === 'number') table[k.toUpperCase()] = v;
    return createStaticRates(table);
  } catch {
    return createStaticRates(DEFAULT_RATES_PER_INR);
  }
}
