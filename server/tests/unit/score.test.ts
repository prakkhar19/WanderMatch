import { describe, expect, it } from 'vitest';
import { matchingConfig } from '../../src/config/matching';
import {
  DEFAULT_RATES_PER_INR,
  computeCompatibility,
  createStaticRates,
  haversineKm,
  jaccard,
  scoreBudget,
  scoreDates,
  scoreDestination,
  scoreStyle,
  type Scorable,
} from '../../src/services/matching/score';

const rates = createStaticRates(DEFAULT_RATES_PER_INR);
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const base = (overrides: Partial<Scorable> = {}): Scorable => ({
  destinationKey: 'manali-india',
  regionKey: 'in-himachal',
  location: { lat: 32.2432, lng: 77.1892 },
  startDate: d('2030-01-10'),
  endDate: d('2030-01-17'),
  minOverlapDays: 2,
  budgetMinMinor: 2_000_000,
  budgetMaxMinor: 4_000_000,
  currency: 'INR',
  interests: ['trekking', 'mountains', 'food', 'photography'],
  travelStyle: 'adventure-seeker',
  ...overrides,
});

describe('configuration', () => {
  it('uses the specified weights and they sum to 100%', () => {
    expect(matchingConfig.weights).toEqual({
      destination: 0.3,
      dates: 0.25,
      interests: 0.25,
      budget: 0.15,
      travelStyle: 0.05,
    });
    expect(Object.values(matchingConfig.weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });
});

describe('destination compatibility', () => {
  it('scores an exact normalised match as 1', () => {
    expect(scoreDestination(base(), base())).toEqual({ score: 1, kind: 'exact' });
  });
  it('gives partial credit to destinations in the same curated region', () => {
    const spiti = base({ destinationKey: 'spiti-valley-india', location: { lat: 32.2461, lng: 78.0349 } });
    expect(scoreDestination(base(), spiti)).toEqual({ score: matchingConfig.nearbyDestinationScore, kind: 'nearby' });
  });
  it('gives partial credit to structured destinations within the nearby radius', () => {
    const close = base({ destinationKey: 'somewhere-else', regionKey: 'other', location: { lat: 32.5, lng: 77.3 } });
    expect(scoreDestination(base(), close).kind).toBe('nearby');
  });
  it('scores unrelated destinations as 0', () => {
    const goa = base({ destinationKey: 'goa-india', regionKey: 'in-goa', location: { lat: 15.2993, lng: 74.124 } });
    expect(scoreDestination(base(), goa)).toEqual({ score: 0, kind: 'none' });
  });
  it('never treats two free-text destinations without structure as nearby', () => {
    const a = base({ destinationKey: 'a', regionKey: null, location: null });
    const b = base({ destinationKey: 'b', regionKey: null, location: null });
    expect(scoreDestination(a, b).kind).toBe('none');
  });
  it('computes great-circle distance', () => {
    expect(haversineKm({ lat: 28.6139, lng: 77.209 }, { lat: 19.076, lng: 72.8777 })).toBeGreaterThan(1100);
    expect(haversineKm({ lat: 28.6139, lng: 77.209 }, { lat: 19.076, lng: 72.8777 })).toBeLessThan(1200);
  });
});

describe('date compatibility', () => {
  it('is 1 for identical ranges', () => {
    expect(scoreDates(base(), base())).toMatchObject({ score: 1, overlapDays: 8, eligible: true });
  });
  it('counts inclusive overlapping days', () => {
    const b = base({ startDate: d('2030-01-13'), endDate: d('2030-01-20') });
    const r = scoreDates(base(), b);
    expect(r.overlapDays).toBe(5); // 13,14,15,16,17
    expect(r.score).toBeCloseTo((2 * 5) / (8 + 8), 6);
    expect(r.eligible).toBe(true);
  });
  it('does not reward nearby dates that never overlap', () => {
    const b = base({ startDate: d('2030-01-18'), endDate: d('2030-01-25') });
    expect(scoreDates(base(), b)).toMatchObject({ score: 0, overlapDays: 0, eligible: false });
  });
  it('rejects overlap below the stricter minimum', () => {
    const b = base({ startDate: d('2030-01-17'), endDate: d('2030-01-24'), minOverlapDays: 3 });
    expect(scoreDates(base(), b)).toMatchObject({ score: 0, overlapDays: 1, requiredDays: 3, eligible: false });
  });
  it('caps the requirement at the shorter trip so a weekend inside a long trip can match', () => {
    const weekend = base({ startDate: d('2030-01-12'), endDate: d('2030-01-13'), minOverlapDays: 5 });
    const r = scoreDates(base(), weekend);
    expect(r).toMatchObject({ overlapDays: 2, requiredDays: 2, eligible: true });
    expect(r.score).toBeCloseTo(4 / 10, 6); // accounts for trip duration: a short share of the long trip
  });
});

describe('interest similarity (Jaccard)', () => {
  it('computes |A∩B| / |A∪B|', () => {
    expect(jaccard(['a', 'b', 'c', 'd'], ['c', 'd', 'e'])).toEqual({ score: 2 / 5, shared: ['c', 'd'] });
  });
  it('is 1 for identical sets and 0 for disjoint sets', () => {
    expect(jaccard(['a', 'b'], ['b', 'a']).score).toBe(1);
    expect(jaccard(['a'], ['b']).score).toBe(0);
  });
  it('handles empty sets safely', () => {
    expect(jaccard([], [])).toEqual({ score: 0, shared: [] });
    expect(jaccard(['a'], [])).toEqual({ score: 0, shared: [] });
  });
  it('ignores duplicates', () => {
    expect(jaccard(['a', 'a', 'b'], ['a']).score).toBe(0.5);
  });
});

describe('budget compatibility', () => {
  it('is 1 when one range sits inside the other', () => {
    expect(scoreBudget(base(), base({ budgetMinMinor: 2_500_000, budgetMaxMinor: 3_000_000 }), rates)).toEqual({
      score: 1,
      available: true,
    });
  });
  it('scores partial overlap by the share of the narrower range', () => {
    const b = base({ budgetMinMinor: 3_500_000, budgetMaxMinor: 5_500_000 });
    expect(scoreBudget(base(), b, rates).score).toBeCloseTo(0.5, 6); // 5k overlap of a 20k range → floor of 0.5
    const c = base({ budgetMinMinor: 2_500_000, budgetMaxMinor: 4_500_000 });
    expect(scoreBudget(base(), c, rates).score).toBeCloseTo(0.75, 6);
  });
  it('decays to 0 as disjoint ranges move apart', () => {
    const near = base({ budgetMinMinor: 4_200_000, budgetMaxMinor: 5_000_000 });
    const far = base({ budgetMinMinor: 20_000_000, budgetMaxMinor: 30_000_000 });
    const nearScore = scoreBudget(base(), near, rates).score!;
    expect(nearScore).toBeGreaterThan(0.3);
    expect(nearScore).toBeLessThan(0.5);
    expect(scoreBudget(base(), far, rates).score).toBe(0);
  });
  it('handles exact single-value budgets', () => {
    const point = base({ budgetMinMinor: 3_000_000, budgetMaxMinor: 3_000_000 });
    expect(scoreBudget(point, point, rates).score).toBe(1);
  });
  it('converts different currencies before comparing', () => {
    // 20,000–40,000 INR ≈ 240–480 USD at the reference rate
    const usd = base({ currency: 'USD', budgetMinMinor: 24_000, budgetMaxMinor: 48_000 });
    const r = scoreBudget(base(), usd, rates);
    expect(r.available).toBe(true);
    expect(r.score).toBeCloseTo(1, 2);
  });
  it('is symmetric', () => {
    const b = base({ budgetMinMinor: 3_500_000, budgetMaxMinor: 9_000_000 });
    expect(scoreBudget(base(), b, rates)).toEqual(scoreBudget(b, base(), rates));
  });
  it('marks the factor unavailable — never guesses — when a rate is missing', () => {
    const noRates = createStaticRates({ INR: 1 });
    const usd = base({ currency: 'USD', budgetMinMinor: 24_000, budgetMaxMinor: 48_000 });
    expect(scoreBudget(base(), usd, noRates)).toEqual({ score: null, available: false });
  });
  it('needs no rates at all when both budgets share a currency', () => {
    const noRates = createStaticRates({});
    const a = base({ currency: 'USD' });
    expect(scoreBudget(a, a, noRates)).toEqual({ score: 1, available: true });
  });
});

describe('travel style compatibility', () => {
  it('is 1 for the same style, symmetric, and uses the matrix', () => {
    expect(scoreStyle('digital-nomad', 'digital-nomad')).toBe(1);
    expect(scoreStyle('budget-backpacker', 'adventure-seeker')).toBe(0.8);
    expect(scoreStyle('adventure-seeker', 'budget-backpacker')).toBe(0.8);
    expect(scoreStyle('budget-backpacker', 'luxury-traveler')).toBe(0.1);
  });
});

describe('overall compatibility', () => {
  it('scores a perfect pair 100 with clear explanations', () => {
    const r = computeCompatibility(base(), base(), rates);
    expect(r.score).toBe(100);
    expect(r.eligible).toBe(true);
    expect(r.explanations).toEqual([
      'Same destination',
      'Dates overlap by 8 days',
      '4 shared interests: Food, Mountains, Photography, Trekking',
      'Similar budget',
      'Same travel style',
    ]);
  });
  it('applies the weights exactly', () => {
    const b = base({
      startDate: d('2030-01-13'),
      endDate: d('2030-01-20'), // dates 0.625
      interests: ['trekking', 'mountains', 'beaches'], // jaccard 2/5
      budgetMinMinor: 2_500_000,
      budgetMaxMinor: 4_500_000, // 0.75
      travelStyle: 'nature-lover', // 0.8
    });
    const expected = 0.3 * 1 + 0.25 * 0.625 + 0.25 * 0.4 + 0.15 * 0.75 + 0.05 * 0.8;
    const r = computeCompatibility(base(), b, rates);
    expect(r.score).toBe(Math.round(expected * 100));
    expect(r.breakdown.dates.score).toBeCloseTo(0.625, 3);
    expect(r.breakdown.interests.score).toBeCloseTo(0.4, 3);
    expect(r.sharedInterests).toEqual(['mountains', 'trekking']);
    expect(r.explanations).toContain('Dates overlap by 5 days');
    expect(r.explanations).toContain('Compatible travel styles');
  });
  it('is symmetric', () => {
    const b = base({
      startDate: d('2030-01-13'),
      endDate: d('2030-01-22'),
      interests: ['food'],
      travelStyle: 'luxury-traveler',
      budgetMinMinor: 9_000_000,
      budgetMaxMinor: 12_000_000,
    });
    expect(computeCompatibility(base(), b, rates).score).toBe(computeCompatibility(b, base(), rates).score);
  });
  it('renormalises the remaining weights when budget cannot be compared', () => {
    const noRates = createStaticRates({ INR: 1 });
    const usd = base({ currency: 'USD', budgetMinMinor: 24_000, budgetMaxMinor: 48_000 });
    const r = computeCompatibility(base(), usd, noRates);
    expect(r.breakdown.budget).toEqual({ score: null, weight: 0.15, available: false });
    expect(r.score).toBe(100); // every available factor is perfect → still 100, not 85
    expect(r.explanations).toContain('Budgets are in different currencies and could not be compared');
  });
  it('marks different destinations and insufficient overlap as ineligible', () => {
    expect(
      computeCompatibility(base(), base({ destinationKey: 'goa-india', regionKey: 'in-goa', location: null }), rates)
        .eligible,
    ).toBe(false);
    expect(
      computeCompatibility(base(), base({ startDate: d('2030-02-01'), endDate: d('2030-02-05') }), rates).eligible,
    ).toBe(false);
  });
  it('always stays within 0–100', () => {
    const worst = base({
      destinationKey: 'x',
      regionKey: null,
      location: null,
      startDate: d('2031-01-01'),
      endDate: d('2031-01-02'),
      interests: [],
      budgetMinMinor: 900_000_000,
      budgetMaxMinor: 900_000_000,
      travelStyle: 'luxury-traveler',
    });
    const r = computeCompatibility(base({ travelStyle: 'budget-backpacker' }), worst, rates);
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
  });
  it('never puts private data into explanations', () => {
    const text = computeCompatibility(base(), base(), rates).explanations.join(' ');
    expect(text).not.toMatch(/@|\d{6,}|INR|₹/);
  });
});
