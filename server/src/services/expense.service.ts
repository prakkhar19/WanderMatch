import mongoose from 'mongoose';
import {
  computeBalances,
  computeShares,
  formatMoney,
  parseISODate,
  suggestTransfers,
  toISODate,
  type CurrencyCode,
  type CurrencySummary,
  type ExpenseDTO,
  type ExpenseInput,
  type ExpenseSummaryDTO,
  type SettlementDTO,
} from '@wandermatch/shared';
import { Expense, Settlement, TripMembership } from '../models';
import { badRequest, notFound, pageMeta } from '../utils/http';
import { activeMemberIds, assertWritable, logActivity, notifyMembers, requireMember } from './trip.service';
import { PUBLIC_USER_FIELDS, toPublicUser } from './user.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lean = any;

const toDTO = (e: Lean): ExpenseDTO => ({
  id: String(e._id),
  tripId: String(e.trip),
  description: e.description,
  category: e.category,
  amountMinor: e.amountMinor,
  currency: e.currency as CurrencyCode,
  date: toISODate(e.date),
  payer: toPublicUser(e.payer, 'limited'),
  participants: e.participants.map(String),
  splitMethod: e.splitMethod,
  shares: e.shares.map((s: Lean) => ({
    user: String(s.user),
    amountMinor: s.amountMinor,
    ...(s.percentage != null ? { percentage: s.percentage } : {}),
  })),
  notes: e.notes ?? '',
  settlementStatus: e.settlementStatus,
  createdBy: String(e.createdBy),
  createdAt: new Date(e.createdAt).toISOString(),
  updatedAt: new Date(e.updatedAt).toISOString(),
});

const toSettlementDTO = (s: Lean): SettlementDTO => ({
  id: String(s._id),
  from: String(s.from),
  to: String(s.to),
  amountMinor: s.amountMinor,
  currency: s.currency as CurrencyCode,
  note: s.note ?? '',
  recordedBy: String(s.recordedBy),
  createdAt: new Date(s.createdAt).toISOString(),
});

/** Everyone who is or ever was on the trip — past members may still appear in old expenses. */
async function knownMemberIds(tripId: string): Promise<string[]> {
  const rows = await TripMembership.find({ trip: tripId, status: { $in: ['ACTIVE', 'LEFT', 'REMOVED'] } })
    .select('user')
    .lean();
  return rows.map((r) => String(r.user));
}

/**
 * The server is the only authority on money: shares are always recomputed here
 * from the split inputs — client-sent share amounts are never trusted or stored.
 */
async function buildExpense(tripId: string, input: ExpenseInput) {
  const members = new Set(await activeMemberIds(tripId));
  if (!members.has(input.payer))
    throw badRequest('The payer must be a current member of this trip.', 'PAYER_NOT_MEMBER');
  if (!input.participants.every((p) => members.has(p)))
    throw badRequest('Every participant must be a current member of this trip.', 'PARTICIPANT_NOT_MEMBER');
  const shares = computeShares({
    method: input.splitMethod,
    amountMinor: input.amountMinor,
    participants: input.participants,
    ...(input.customAmounts ? { customAmounts: input.customAmounts } : {}),
    ...(input.percentages ? { percentages: input.percentages } : {}),
  });
  return {
    description: input.description,
    category: input.category,
    amountMinor: input.amountMinor,
    currency: input.currency,
    date: parseISODate(input.date),
    payer: input.payer,
    participants: input.participants,
    splitMethod: input.splitMethod,
    shares: shares.map((s) => ({
      ...s,
      ...(input.splitMethod === 'PERCENTAGE' ? { percentage: input.percentages![s.user] } : {}),
    })),
    notes: input.notes,
  };
}

export async function listExpenses(tripId: string, userId: string, page: number, limit: number) {
  await requireMember(tripId, userId);
  const [rows, total] = await Promise.all([
    Expense.find({ trip: tripId })
      .populate({ path: 'payer', select: PUBLIC_USER_FIELDS })
      .sort({ date: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Expense.countDocuments({ trip: tripId }),
  ]);
  return { items: rows.map(toDTO), meta: pageMeta(page, limit, total) };
}

async function loadExpense(tripId: string, expenseId: string): Promise<ExpenseDTO> {
  const row = await Expense.findOne({ _id: expenseId, trip: tripId })
    .populate({ path: 'payer', select: PUBLIC_USER_FIELDS })
    .lean();
  if (!row) throw notFound('Expense');
  return toDTO(row);
}

export async function createExpense(tripId: string, userId: string, input: ExpenseInput): Promise<ExpenseDTO> {
  const { trip } = await requireMember(tripId, userId);
  assertWritable(trip);
  const data = await buildExpense(tripId, input);
  const expense = await Expense.create({ ...data, trip: tripId, createdBy: userId });
  const amount = formatMoney(input.amountMinor, input.currency);
  await logActivity(tripId, userId, 'EXPENSES', 'added', `Added "${input.description}" (${amount})`, {
    amountMinor: input.amountMinor,
    currency: input.currency,
    splitMethod: input.splitMethod,
  });
  await notifyMembers(
    tripId,
    userId,
    'EXPENSE_UPDATE',
    `New expense on ${trip.title}`,
    `"${input.description}" — ${amount}`,
    `/trips/${tripId}/expenses`,
  );
  return loadExpense(tripId, String(expense._id));
}

export async function updateExpense(
  tripId: string,
  expenseId: string,
  userId: string,
  input: ExpenseInput,
): Promise<ExpenseDTO> {
  const { trip } = await requireMember(tripId, userId);
  assertWritable(trip);
  const before = await Expense.findOne({ _id: expenseId, trip: tripId }).lean();
  if (!before) throw notFound('Expense');
  const data = await buildExpense(tripId, input);
  await Expense.updateOne({ _id: expenseId, trip: tripId }, { $set: { ...data, updatedBy: userId } });
  await logActivity(
    tripId,
    userId,
    'EXPENSES',
    'updated',
    `Updated "${input.description}" (${formatMoney(input.amountMinor, input.currency)})`,
    {
      previous: {
        amountMinor: before.amountMinor,
        currency: before.currency,
        splitMethod: before.splitMethod,
        payer: String(before.payer),
      },
      next: {
        amountMinor: input.amountMinor,
        currency: input.currency,
        splitMethod: input.splitMethod,
        payer: input.payer,
      },
    },
  );
  return loadExpense(tripId, expenseId);
}

export async function deleteExpense(tripId: string, expenseId: string, userId: string): Promise<void> {
  const { trip } = await requireMember(tripId, userId);
  assertWritable(trip);
  const removed = await Expense.findOneAndDelete({ _id: expenseId, trip: tripId }).lean();
  if (!removed) throw notFound('Expense');
  await logActivity(
    tripId,
    userId,
    'EXPENSES',
    'removed',
    `Removed "${removed.description}" (${formatMoney(removed.amountMinor, removed.currency as CurrencyCode)})`,
    {
      amountMinor: removed.amountMinor,
      currency: removed.currency,
    },
  );
}

/** A settled expense is treated as already squared up and leaves the balance calculation. */
export async function setExpenseSettled(
  tripId: string,
  expenseId: string,
  userId: string,
  settled: boolean,
): Promise<ExpenseDTO> {
  const { trip } = await requireMember(tripId, userId);
  assertWritable(trip);
  const updated = await Expense.findOneAndUpdate(
    { _id: expenseId, trip: tripId },
    { $set: { settlementStatus: settled ? 'SETTLED' : 'OPEN', updatedBy: userId } },
    { new: true },
  ).lean();
  if (!updated) throw notFound('Expense');
  await logActivity(
    tripId,
    userId,
    'EXPENSES',
    settled ? 'settled' : 'reopened',
    `Marked "${updated.description}" as ${settled ? 'settled' : 'not settled'}`,
  );
  return loadExpense(tripId, expenseId);
}

export async function getSummary(tripId: string, userId: string): Promise<ExpenseSummaryDTO> {
  await requireMember(tripId, userId);
  const [expenses, settlements, memberIds] = await Promise.all([
    Expense.find({ trip: tripId }).lean(),
    Settlement.find({ trip: tripId }).sort({ createdAt: -1 }).lean(),
    knownMemberIds(tripId),
  ]);
  const involved = new Set(memberIds);
  for (const e of expenses) {
    involved.add(String(e.payer));
    for (const s of e.shares) involved.add(String(s.user));
  }
  const ids = [...involved].sort();
  const users = await mongoose
    .model('User')
    .find({ _id: { $in: ids } })
    .select(PUBLIC_USER_FIELDS)
    .lean();

  // One independent ledger per currency. Amounts in different currencies are never added together.
  const currencies = [
    ...new Set([...expenses.map((e) => e.currency), ...settlements.map((s) => s.currency)]),
  ].sort() as CurrencyCode[];
  const blocks: CurrencySummary[] = currencies.map((currency) => {
    const inCurrency = expenses.filter((e) => e.currency === currency);
    const open = inCurrency.filter((e) => e.settlementStatus !== 'SETTLED');
    const paid: Record<string, number> = {};
    const owed: Record<string, number> = {};
    for (const id of ids) {
      paid[id] = 0;
      owed[id] = 0;
    }
    for (const e of inCurrency) {
      paid[String(e.payer)] = (paid[String(e.payer)] ?? 0) + e.amountMinor;
      for (const s of e.shares) owed[String(s.user)] = (owed[String(s.user)] ?? 0) + s.amountMinor;
    }
    const balances = computeBalances(
      ids,
      open.map((e) => ({
        payer: String(e.payer),
        amountMinor: e.amountMinor,
        shares: e.shares.map((s: Lean) => ({ user: String(s.user), amountMinor: s.amountMinor })),
      })),
      settlements
        .filter((s) => s.currency === currency)
        .map((s) => ({ from: String(s.from), to: String(s.to), amountMinor: s.amountMinor })),
    );
    return {
      currency,
      totalMinor: inCurrency.reduce((sum, e) => sum + e.amountMinor, 0),
      paid,
      owed,
      balances,
      suggestedTransfers: suggestTransfers(balances),
    };
  });
  return {
    members: users.map((u) => toPublicUser(u, 'limited')),
    currencies: blocks,
    settlements: settlements.map(toSettlementDTO),
  };
}

/**
 * Records that two members consider an amount squared up between them.
 * This is bookkeeping only — WanderMatch does not move money.
 */
export async function recordSettlement(
  tripId: string,
  userId: string,
  input: { from: string; to: string; amountMinor: number; currency: CurrencyCode; note: string },
): Promise<SettlementDTO> {
  const { trip } = await requireMember(tripId, userId);
  assertWritable(trip);
  const known = new Set(await knownMemberIds(tripId));
  if (!known.has(input.from) || !known.has(input.to))
    throw badRequest('Both people must be members of this trip.', 'PARTICIPANT_NOT_MEMBER');
  const settlement = await Settlement.create({ ...input, trip: tripId, recordedBy: userId });
  const amount = formatMoney(input.amountMinor, input.currency);
  await logActivity(tripId, userId, 'EXPENSES', 'settlement', `Recorded a settlement of ${amount}`, {
    from: input.from,
    to: input.to,
    amountMinor: input.amountMinor,
    currency: input.currency,
  });
  await notifyMembers(
    tripId,
    userId,
    'EXPENSE_UPDATE',
    `Settlement recorded on ${trip.title}`,
    `${amount} was marked as settled.`,
    `/trips/${tripId}/expenses`,
  );
  return toSettlementDTO(settlement.toObject());
}

export async function deleteSettlement(tripId: string, settlementId: string, userId: string): Promise<void> {
  const { trip } = await requireMember(tripId, userId);
  assertWritable(trip);
  const removed = await Settlement.findOneAndDelete({ _id: settlementId, trip: tripId }).lean();
  if (!removed) throw notFound('Settlement');
  await logActivity(
    tripId,
    userId,
    'EXPENSES',
    'settlement-removed',
    `Removed a settlement of ${formatMoney(removed.amountMinor, removed.currency as CurrencyCode)}`,
  );
}
