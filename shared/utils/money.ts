import { CURRENCIES, type CurrencyCode, type SplitMethod } from '../constants';

/**
 * Money is always handled as an integer number of minor units (paise, cents…)
 * tagged with an explicit ISO currency code. Floats never touch stored amounts.
 */

export function currencyDecimals(currency: CurrencyCode): number {
  return CURRENCIES[currency].decimals;
}

/** Convert a decimal major-unit amount (e.g. 1499.5) into integer minor units. */
export function toMinor(amount: number, currency: CurrencyCode): number {
  const factor = 10 ** currencyDecimals(currency);
  return Math.round((amount + Number.EPSILON) * factor);
}

export function fromMinor(minor: number, currency: CurrencyCode): number {
  return minor / 10 ** currencyDecimals(currency);
}

/** Format using the currency code (never a hard-coded symbol). */
export function formatMoney(minor: number, currency: CurrencyCode, locale = 'en-IN'): string {
  const decimals = currencyDecimals(currency);
  const value = fromMinor(minor, currency);
  const hasFraction = decimals > 0 && minor % 10 ** decimals !== 0;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      minimumFractionDigits: hasFraction ? decimals : 0,
      maximumFractionDigits: decimals,
    })
      .format(value)
      .replace(/\u00a0/g, ' ');
  } catch {
    return `${currency} ${value.toFixed(hasFraction ? decimals : 0)}`;
  }
}

export class SplitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SplitError';
  }
}

export interface SplitInput {
  method: SplitMethod;
  /** Total in minor units; positive integer. */
  amountMinor: number;
  /** Participant ids. Order does not matter — results are deterministic. */
  participants: string[];
  /** CUSTOM: exact minor-unit amount per participant. */
  customAmounts?: Record<string, number>;
  /** PERCENTAGE: percent per participant, up to 2 decimal places, summing to 100. */
  percentages?: Record<string, number>;
}

export interface Share {
  user: string;
  amountMinor: number;
}

/**
 * Largest-remainder allocation. Every participant gets floor(exact share); the
 * leftover minor units are handed out one each, largest fractional remainder
 * first, ties broken by ascending participant id. The result always sums to
 * `total` exactly and does not depend on input order.
 */
function allocate(total: number, weights: { user: string; weight: number }[]): Share[] {
  const weightSum = weights.reduce((s, w) => s + w.weight, 0);
  if (weightSum <= 0) throw new SplitError('Split weights must be greater than zero');
  // Integer arithmetic only: weights are integers (1 for equal, basis points for %).
  const rows = weights.map((w) => {
    const numerator = total * w.weight;
    const base = Math.floor(numerator / weightSum);
    return { user: w.user, base, remainder: numerator - base * weightSum };
  });
  let leftover = total - rows.reduce((s, r) => s + r.base, 0);
  const order = [...rows].sort((a, b) => b.remainder - a.remainder || (a.user < b.user ? -1 : a.user > b.user ? 1 : 0));
  for (const row of order) {
    if (leftover <= 0) break;
    row.base += 1;
    leftover -= 1;
  }
  return rows.map((r) => ({ user: r.user, amountMinor: r.base })).sort((a, b) => (a.user < b.user ? -1 : 1));
}

/** Compute each participant's share. Throws SplitError when the input is inconsistent. */
export function computeShares(input: SplitInput): Share[] {
  const { method, amountMinor } = input;
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new SplitError('Amount must be a positive whole number of minor units');
  }
  const participants = [...new Set(input.participants)];
  if (participants.length === 0) throw new SplitError('At least one participant is required');
  if (participants.length !== input.participants.length) throw new SplitError('Participants must be unique');

  if (method === 'EQUAL') {
    return allocate(
      amountMinor,
      participants.map((user) => ({ user, weight: 1 })),
    );
  }

  if (method === 'CUSTOM') {
    const amounts = input.customAmounts ?? {};
    const extra = Object.keys(amounts).filter((k) => !participants.includes(k));
    if (extra.length) throw new SplitError('Custom amounts were given for someone who is not a participant');
    const shares = participants.map((user) => {
      const value = amounts[user];
      if (value === undefined) throw new SplitError('Every participant needs a custom amount');
      if (!Number.isInteger(value) || value < 0)
        throw new SplitError('Custom amounts must be non-negative whole minor units');
      return { user, amountMinor: value };
    });
    const sum = shares.reduce((s, x) => s + x.amountMinor, 0);
    if (sum !== amountMinor) {
      throw new SplitError(`Custom amounts add up to ${sum} but the expense total is ${amountMinor} (minor units)`);
    }
    return shares.sort((a, b) => (a.user < b.user ? -1 : 1));
  }

  if (method === 'PERCENTAGE') {
    const pct = input.percentages ?? {};
    const extra = Object.keys(pct).filter((k) => !participants.includes(k));
    if (extra.length) throw new SplitError('Percentages were given for someone who is not a participant');
    const weights = participants.map((user) => {
      const value = pct[user];
      if (value === undefined) throw new SplitError('Every participant needs a percentage');
      if (!Number.isFinite(value) || value < 0 || value > 100)
        throw new SplitError('Percentages must be between 0 and 100');
      const basisPoints = Math.round(value * 100);
      if (Math.abs(basisPoints - value * 100) > 1e-6)
        throw new SplitError('Percentages support at most two decimal places');
      return { user, weight: basisPoints };
    });
    const totalBp = weights.reduce((s, w) => s + w.weight, 0);
    if (totalBp !== 10000) throw new SplitError(`Percentages must add up to 100 (currently ${totalBp / 100})`);
    return allocate(amountMinor, weights);
  }

  throw new SplitError('Unknown split method');
}

export interface BalanceExpense {
  payer: string;
  amountMinor: number;
  shares: Share[];
}
export interface BalanceSettlement {
  from: string;
  to: string;
  amountMinor: number;
}
export interface Transfer {
  from: string;
  to: string;
  amountMinor: number;
}

/**
 * Net position per person for ONE currency: positive = is owed money,
 * negative = owes money. Settlements recorded as "from paid to" reduce debts.
 */
export function computeBalances(
  members: string[],
  expenses: BalanceExpense[],
  settlements: BalanceSettlement[] = [],
): Record<string, number> {
  const net: Record<string, number> = {};
  for (const m of members) net[m] = 0;
  const add = (user: string, delta: number) => {
    net[user] = (net[user] ?? 0) + delta;
  };
  for (const e of expenses) {
    add(e.payer, e.amountMinor);
    for (const s of e.shares) add(s.user, -s.amountMinor);
  }
  for (const s of settlements) {
    add(s.from, s.amountMinor);
    add(s.to, -s.amountMinor);
  }
  return net;
}

/** Greedy minimal-transfer suggestion; deterministic (ties broken by id). */
export function suggestTransfers(net: Record<string, number>): Transfer[] {
  const byAmountThenId = (a: { user: string; amount: number }, b: { user: string; amount: number }) =>
    b.amount - a.amount || (a.user < b.user ? -1 : 1);
  const debtors = Object.entries(net)
    .filter(([, v]) => v < 0)
    .map(([user, v]) => ({ user, amount: -v }))
    .sort(byAmountThenId);
  const creditors = Object.entries(net)
    .filter(([, v]) => v > 0)
    .map(([user, v]) => ({ user, amount: v }))
    .sort(byAmountThenId);
  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i]!.amount, creditors[j]!.amount);
    if (pay > 0) transfers.push({ from: debtors[i]!.user, to: creditors[j]!.user, amountMinor: pay });
    debtors[i]!.amount -= pay;
    creditors[j]!.amount -= pay;
    if (debtors[i]!.amount === 0) i += 1;
    if (creditors[j]!.amount === 0) j += 1;
  }
  return transfers;
}
