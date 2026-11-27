import { describe, expect, it } from 'vitest';
import {
  SplitError,
  computeBalances,
  computeShares,
  formatMoney,
  suggestTransfers,
  toMinor,
} from '@wandermatch/shared';

const sum = (shares: { amountMinor: number }[]) => shares.reduce((s, x) => s + x.amountMinor, 0);

describe('money helpers', () => {
  it('converts major units to integer minor units without float drift', () => {
    expect(toMinor(1499.99, 'INR')).toBe(149_999);
    expect(toMinor(0.1 + 0.2, 'USD')).toBe(30);
    expect(toMinor(1.005, 'USD')).toBe(101);
    expect(toMinor(1200, 'JPY')).toBe(1200); // zero-decimal currency
  });
  it('formats with the currency code, not a symbol', () => {
    expect(formatMoney(150_000, 'INR')).toMatch(/INR/);
    expect(formatMoney(150_000, 'INR')).toMatch(/1,500/);
    expect(formatMoney(150_050, 'INR')).toMatch(/1,500\.50/);
  });
});

describe('equal split', () => {
  it('splits evenly when divisible', () => {
    expect(computeShares({ method: 'EQUAL', amountMinor: 90_000, participants: ['a', 'b', 'c'] })).toEqual([
      { user: 'a', amountMinor: 30_000 },
      { user: 'b', amountMinor: 30_000 },
      { user: 'c', amountMinor: 30_000 },
    ]);
  });
  it('distributes leftover minor units deterministically and sums exactly', () => {
    const shares = computeShares({ method: 'EQUAL', amountMinor: 10_000, participants: ['c', 'a', 'b'] });
    expect(shares).toEqual([
      { user: 'a', amountMinor: 3334 },
      { user: 'b', amountMinor: 3333 },
      { user: 'c', amountMinor: 3333 },
    ]);
    expect(sum(shares)).toBe(10_000);
  });
  it('does not depend on participant order', () => {
    const one = computeShares({ method: 'EQUAL', amountMinor: 100, participants: ['x', 'y', 'z'] });
    const two = computeShares({ method: 'EQUAL', amountMinor: 100, participants: ['z', 'x', 'y'] });
    expect(one).toEqual(two);
  });
  it('handles amounts smaller than the number of participants', () => {
    const shares = computeShares({ method: 'EQUAL', amountMinor: 2, participants: ['a', 'b', 'c'] });
    expect(shares.map((s) => s.amountMinor)).toEqual([1, 1, 0]);
  });
});

describe('custom split', () => {
  it('accepts amounts that add up to the total', () => {
    const shares = computeShares({
      method: 'CUSTOM',
      amountMinor: 10_000,
      participants: ['a', 'b'],
      customAmounts: { a: 7_500, b: 2_500 },
    });
    expect(shares).toEqual([
      { user: 'a', amountMinor: 7_500 },
      { user: 'b', amountMinor: 2_500 },
    ]);
  });
  it('rejects amounts that do not add up', () => {
    expect(() =>
      computeShares({
        method: 'CUSTOM',
        amountMinor: 10_000,
        participants: ['a', 'b'],
        customAmounts: { a: 7_500, b: 2_000 },
      }),
    ).toThrow(SplitError);
  });
  it('rejects missing, negative, fractional or foreign entries', () => {
    expect(() =>
      computeShares({ method: 'CUSTOM', amountMinor: 100, participants: ['a', 'b'], customAmounts: { a: 100 } }),
    ).toThrow(/Every participant/);
    expect(() =>
      computeShares({
        method: 'CUSTOM',
        amountMinor: 100,
        participants: ['a', 'b'],
        customAmounts: { a: 150, b: -50 },
      }),
    ).toThrow(SplitError);
    expect(() =>
      computeShares({
        method: 'CUSTOM',
        amountMinor: 100,
        participants: ['a', 'b'],
        customAmounts: { a: 50.5, b: 49.5 },
      }),
    ).toThrow(SplitError);
    expect(() =>
      computeShares({ method: 'CUSTOM', amountMinor: 100, participants: ['a'], customAmounts: { a: 50, z: 50 } }),
    ).toThrow(/not a participant/);
  });
});

describe('percentage split', () => {
  it('splits by percentage', () => {
    expect(
      computeShares({
        method: 'PERCENTAGE',
        amountMinor: 20_000,
        participants: ['a', 'b', 'c'],
        percentages: { a: 50, b: 30, c: 20 },
      }),
    ).toEqual([
      { user: 'a', amountMinor: 10_000 },
      { user: 'b', amountMinor: 6_000 },
      { user: 'c', amountMinor: 4_000 },
    ]);
  });
  it('rounds with the largest-remainder method so shares always sum to the total', () => {
    const shares = computeShares({
      method: 'PERCENTAGE',
      amountMinor: 10_001,
      participants: ['a', 'b', 'c'],
      percentages: { a: 33.33, b: 33.33, c: 33.34 },
    });
    expect(sum(shares)).toBe(10_001);
    expect(shares).toEqual([
      { user: 'a', amountMinor: 3333 },
      { user: 'b', amountMinor: 3333 },
      { user: 'c', amountMinor: 3335 },
    ]);
  });
  it('rejects percentages that do not total 100', () => {
    expect(() =>
      computeShares({
        method: 'PERCENTAGE',
        amountMinor: 100,
        participants: ['a', 'b'],
        percentages: { a: 60, b: 30 },
      }),
    ).toThrow(/add up to 100/);
    expect(() =>
      computeShares({
        method: 'PERCENTAGE',
        amountMinor: 100,
        participants: ['a', 'b'],
        percentages: { a: 60, b: 50 },
      }),
    ).toThrow(SplitError);
  });
  it('rejects more than two decimal places', () => {
    expect(() =>
      computeShares({
        method: 'PERCENTAGE',
        amountMinor: 100,
        participants: ['a', 'b'],
        percentages: { a: 33.333, b: 66.667 },
      }),
    ).toThrow(/two decimal/);
  });
});

describe('invalid input', () => {
  it('rejects non-positive or fractional totals, empty and duplicate participants', () => {
    expect(() => computeShares({ method: 'EQUAL', amountMinor: 0, participants: ['a'] })).toThrow(SplitError);
    expect(() => computeShares({ method: 'EQUAL', amountMinor: 10.5, participants: ['a'] })).toThrow(SplitError);
    expect(() => computeShares({ method: 'EQUAL', amountMinor: 100, participants: [] })).toThrow(SplitError);
    expect(() => computeShares({ method: 'EQUAL', amountMinor: 100, participants: ['a', 'a'] })).toThrow(SplitError);
  });
});

describe('balances and settlement suggestions', () => {
  const members = ['a', 'b', 'c'];
  const expenses = [
    {
      payer: 'a',
      amountMinor: 9_000,
      shares: computeShares({ method: 'EQUAL', amountMinor: 9_000, participants: members }),
    },
    {
      payer: 'b',
      amountMinor: 3_000,
      shares: computeShares({ method: 'EQUAL', amountMinor: 3_000, participants: ['a', 'b'] }),
    },
  ];

  it('computes net positions that always sum to zero', () => {
    const net = computeBalances(members, expenses);
    expect(net).toEqual({ a: 4_500, b: -1_500, c: -3_000 });
    expect(Object.values(net).reduce((s, v) => s + v, 0)).toBe(0);
  });
  it('suggests the minimal transfers that clear every balance', () => {
    const transfers = suggestTransfers(computeBalances(members, expenses));
    expect(transfers).toEqual([
      { from: 'c', to: 'a', amountMinor: 3_000 },
      { from: 'b', to: 'a', amountMinor: 1_500 },
    ]);
  });
  it('applies recorded settlements', () => {
    const net = computeBalances(members, expenses, [{ from: 'c', to: 'a', amountMinor: 3_000 }]);
    expect(net).toEqual({ a: 1_500, b: -1_500, c: 0 });
    expect(suggestTransfers(net)).toEqual([{ from: 'b', to: 'a', amountMinor: 1_500 }]);
  });
  it('returns no transfers when everyone is square', () => {
    expect(suggestTransfers({ a: 0, b: 0 })).toEqual([]);
  });
  it('stays exact with awkward rounding across many expenses', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      payer: members[i % 3]!,
      amountMinor: 1_000 + i,
      shares: computeShares({ method: 'EQUAL', amountMinor: 1_000 + i, participants: members }),
    }));
    const net = computeBalances(members, many);
    expect(Object.values(net).reduce((s, v) => s + v, 0)).toBe(0);
    const after = { ...net };
    for (const t of suggestTransfers(net)) {
      after[t.from]! += t.amountMinor;
      after[t.to]! -= t.amountMinor;
    }
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
  });
});
