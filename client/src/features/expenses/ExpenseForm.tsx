import { useMemo, useState, type FormEvent } from 'react';
import {
  CURRENCY_CODES,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  SPLIT_METHODS,
  SPLIT_METHOD_LABELS,
  computeShares,
  fromMinor,
  toMinor,
  type CurrencyCode,
  type ExpenseCategory,
  type ExpenseDTO,
  type PublicUser,
  type Share,
  type SplitMethod,
} from '@wandermatch/shared';
import { Button, FormError } from '@/components/common';
import { SelectField, TextAreaField, TextField, optionsFrom } from '@/components/forms';
import { parseAmount } from '@/features/trips/tripMeta';
import { cn, money, todayISO } from '@/lib/format';

export interface ExpensePayload {
  description: string;
  category: ExpenseCategory;
  amountMinor: number;
  currency: CurrencyCode;
  date: string;
  payer: string;
  participants: string[];
  splitMethod: SplitMethod;
  customAmounts?: Record<string, number>;
  percentages?: Record<string, number>;
  notes: string;
}

type Preview = { ok: true; shares: Share[] } | { ok: false; message: string; pending?: boolean };

/**
 * The preview uses the very same `computeShares` the server runs, so what
 * people see before saving is what gets stored. The server still recomputes
 * everything — nothing calculated here is trusted.
 */
export function previewShares(input: {
  method: SplitMethod;
  amountMinor: number | null;
  participants: string[];
  custom: Record<string, string>;
  percent: Record<string, string>;
  currency: CurrencyCode;
}): Preview {
  if (input.amountMinor == null || input.amountMinor <= 0)
    return { ok: false, pending: true, message: 'Enter an amount to see how it will be split.' };
  if (input.participants.length === 0) return { ok: false, message: 'Choose at least one person to split with.' };
  try {
    if (input.method === 'CUSTOM') {
      const customAmounts: Record<string, number> = {};
      for (const id of input.participants) {
        const value = parseAmount(input.custom[id] ?? '');
        if (value == null) return { ok: false, message: 'Enter an amount for every participant.' };
        customAmounts[id] = toMinor(value, input.currency);
      }
      const sum = Object.values(customAmounts).reduce((s, v) => s + v, 0);
      if (sum !== input.amountMinor) {
        const diff = input.amountMinor - sum;
        return {
          ok: false,
          message: `Custom amounts must add up to the total. ${money(Math.abs(diff), input.currency)} ${diff > 0 ? 'still to assign' : 'too much assigned'}.`,
        };
      }
      return {
        ok: true,
        shares: computeShares({
          method: 'CUSTOM',
          amountMinor: input.amountMinor,
          participants: input.participants,
          customAmounts,
        }),
      };
    }
    if (input.method === 'PERCENTAGE') {
      const percentages: Record<string, number> = {};
      for (const id of input.participants) {
        const value = parseAmount(input.percent[id] ?? '');
        if (value == null) return { ok: false, message: 'Enter a percentage for every participant.' };
        percentages[id] = value;
      }
      return {
        ok: true,
        shares: computeShares({
          method: 'PERCENTAGE',
          amountMinor: input.amountMinor,
          participants: input.participants,
          percentages,
        }),
      };
    }
    return {
      ok: true,
      shares: computeShares({ method: 'EQUAL', amountMinor: input.amountMinor, participants: input.participants }),
    };
  } catch (err) {
    // SplitError messages are written for people ("Percentages must add up to 100 (currently 90)").
    return { ok: false, message: err instanceof Error ? err.message : 'This split is not valid.' };
  }
}

export function ExpenseForm({
  members,
  defaultCurrency,
  defaultPayer,
  initial,
  onSubmit,
  onCancel,
  submitting,
  serverError,
}: {
  /** Current members of the trip — the only people who can pay or share an expense. */
  members: PublicUser[];
  defaultCurrency: CurrencyCode;
  defaultPayer: string;
  initial?: ExpenseDTO | null;
  onSubmit: (payload: ExpensePayload) => void;
  onCancel: () => void;
  submitting?: boolean;
  serverError?: string | null;
}) {
  const memberIds = useMemo(() => members.map((m) => m.id), [members]);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [category, setCategory] = useState<ExpenseCategory>(initial?.category ?? 'FOOD');
  const [amount, setAmount] = useState(initial ? String(fromMinor(initial.amountMinor, initial.currency)) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(initial?.currency ?? defaultCurrency);
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [payer, setPayer] = useState(
    initial && memberIds.includes(initial.payer.id)
      ? initial.payer.id
      : memberIds.includes(defaultPayer)
        ? defaultPayer
        : (memberIds[0] ?? ''),
  );
  const [participants, setParticipants] = useState<string[]>(() =>
    initial ? initial.participants.filter((p) => memberIds.includes(p)) : memberIds,
  );
  const [method, setMethod] = useState<SplitMethod>(initial?.splitMethod ?? 'EQUAL');
  const [custom, setCustom] = useState<Record<string, string>>(() =>
    initial?.splitMethod === 'CUSTOM'
      ? Object.fromEntries(initial.shares.map((s) => [s.user, String(fromMinor(s.amountMinor, initial.currency))]))
      : {},
  );
  const [percent, setPercent] = useState<Record<string, string>>(() =>
    initial?.splitMethod === 'PERCENTAGE'
      ? Object.fromEntries(initial.shares.map((s) => [s.user, String(s.percentage ?? '')]))
      : {},
  );
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [touched, setTouched] = useState(false);

  const parsedAmount = parseAmount(amount);
  const amountMinor = parsedAmount == null ? null : toMinor(parsedAmount, currency);
  const preview = previewShares({ method, amountMinor, participants, custom, percent, currency });
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? 'Traveller';

  const errors = {
    description: description.trim().length < 2 ? 'Describe what this expense was for' : undefined,
    amount: amountMinor == null || amountMinor <= 0 ? 'Enter an amount greater than zero' : undefined,
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? undefined : 'Choose the date of the expense',
  };
  const valid = !errors.description && !errors.amount && !errors.date && preview.ok && Boolean(payer);

  const toggle = (id: string) =>
    setParticipants((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : memberIds.filter((m) => m === id || list.includes(m)),
    );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || amountMinor == null) return;
    onSubmit({
      description: description.trim(),
      category,
      amountMinor,
      currency,
      date,
      payer,
      participants,
      splitMethod: method,
      ...(method === 'CUSTOM'
        ? {
            customAmounts: Object.fromEntries(
              participants.map((id) => [id, toMinor(parseAmount(custom[id] ?? '') ?? 0, currency)]),
            ),
          }
        : {}),
      ...(method === 'PERCENTAGE'
        ? { percentages: Object.fromEntries(participants.map((id) => [id, parseAmount(percent[id] ?? '') ?? 0])) }
        : {}),
      notes: notes.trim(),
    });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5" aria-label={initial ? 'Edit expense' : 'Add expense'}>
      <TextField
        label="Description"
        maxLength={140}
        placeholder="e.g. Homestay, two nights"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        error={touched ? errors.description : undefined}
      />
      <div className="stagger grid gap-4 sm:grid-cols-3">
        <TextField
          label="Amount"
          inputMode="decimal"
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={touched ? errors.amount : undefined}
        />
        <SelectField
          label="Currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
          options={CURRENCY_CODES.map((c) => ({ value: c, label: c }))}
        />
        <TextField
          label="Date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={touched ? errors.date : undefined}
        />
        <SelectField
          label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
          options={optionsFrom(EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS)}
        />
        <SelectField
          label="Paid by"
          value={payer}
          onChange={(e) => setPayer(e.target.value)}
          options={members.map((m) => ({ value: m.id, label: m.name }))}
          className="sm:col-span-2"
        />
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-ink-800">Split method</legend>
        <div className="stagger grid gap-2 sm:grid-cols-3">
          {SPLIT_METHODS.map((m) => (
            <label
              key={m}
              className={cn(
                'flex cursor-pointer items-center gap-2.5 rounded-xl border-2 px-3.5 py-2.5 text-sm font-semibold transition',
                method === m
                  ? 'border-brand-600 bg-brand-50 text-brand-900'
                  : 'border-ink-900/8 text-ink-700 hover:border-ink-300',
              )}
            >
              <input
                type="radio"
                name="splitMethod"
                value={m}
                checked={method === m}
                onChange={() => setMethod(m)}
                className="size-4 accent-brand-600"
              />
              {SPLIT_METHOD_LABELS[m]}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-ink-800">Split between</legend>
        <ul className="divide-y divide-ink-100 rounded-2xl border border-ink-900/8">
          {members.map((m) => {
            const included = participants.includes(m.id);
            const share = preview.ok ? preview.shares.find((s) => s.user === m.id) : undefined;
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5">
                <label className="flex min-w-0 flex-1 items-center gap-3 text-sm font-medium text-ink-900">
                  <input
                    type="checkbox"
                    checked={included}
                    onChange={() => toggle(m.id)}
                    className="size-5 shrink-0 rounded-md accent-brand-600"
                  />
                  <span className="truncate">{m.name}</span>
                </label>
                {included && method === 'CUSTOM' && (
                  <input
                    aria-label={`Amount for ${m.name} in ${currency}`}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={custom[m.id] ?? ''}
                    onChange={(e) => setCustom((c) => ({ ...c, [m.id]: e.target.value }))}
                    className="h-10 w-28 rounded-xl border border-ink-200 px-3 text-right text-sm shadow-sm focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 focus:outline-none"
                  />
                )}
                {included && method === 'PERCENTAGE' && (
                  <span className="flex items-center gap-1.5">
                    <input
                      aria-label={`Percentage for ${m.name}`}
                      inputMode="decimal"
                      placeholder="0"
                      value={percent[m.id] ?? ''}
                      onChange={(e) => setPercent((c) => ({ ...c, [m.id]: e.target.value }))}
                      className="h-10 w-20 rounded-xl border border-ink-200 px-3 text-right text-sm shadow-sm focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 focus:outline-none"
                    />
                    <span className="text-sm text-ink-600" aria-hidden>
                      %
                    </span>
                  </span>
                )}
                {included && share && (
                  <span
                    className="w-full text-right text-sm font-semibold text-ink-950 sm:w-32"
                    data-testid={`share-${m.id}`}
                  >
                    {money(share.amountMinor, currency)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <div aria-live="polite" className="mt-2 text-sm">
          {preview.ok ? (
            <p className="text-ink-600" data-testid="split-summary">
              {nameOf(payer)} paid {money(amountMinor, currency)} · split{' '}
              {participants.length === 1 ? 'with 1 person' : `between ${participants.length} people`}. Any leftover
              minor unit is assigned the same way every time.
            </p>
          ) : preview.pending ? (
            <p className="text-ink-500" data-testid="split-hint">
              {preview.message}
            </p>
          ) : (
            <p role="alert" className="font-medium text-red-700" data-testid="split-error">
              {preview.message}
            </p>
          )}
        </div>
      </fieldset>

      <TextAreaField
        label="Notes"
        optional
        rows={2}
        maxLength={500}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      <FormError message={serverError} />
      <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={submitting} disabled={!preview.ok}>
          {initial ? 'Save expense' : 'Add expense'}
        </Button>
      </div>
    </form>
  );
}
