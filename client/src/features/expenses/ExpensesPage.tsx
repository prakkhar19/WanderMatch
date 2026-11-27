import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  CircleDollarSign,
  HandCoins,
  Info,
  Lock,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Scale,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import {
  EXPENSE_CATEGORY_LABELS,
  SPLIT_METHOD_LABELS,
  type CurrencySummary,
  type ExpenseDTO,
  type ExpenseSummaryDTO,
  type PublicUser,
  type SettlementDTO,
  type TripDTO,
} from '@wandermatch/shared';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  ListSkeleton,
  Modal,
  Notice,
  PageHeader,
  PageSkeleton,
  Pagination,
  Skeleton,
  useToast,
} from '@/components/common';
import { useMe } from '@/features/auth/AuthContext';
import { ActivityHistory } from '@/features/trips/ActivityHistory';
import { useTitle } from '@/hooks';
import { api, errorMessage } from '@/lib/api';
import { cn, formatDate, money, timeAgo } from '@/lib/format';
import { qk } from '@/lib/queryClient';
import { ExpenseForm, type ExpensePayload } from './ExpenseForm';

function useRefresh(tripId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['expenses', tripId] });
    void queryClient.invalidateQueries({ queryKey: qk.expenseSummary(tripId) });
    void queryClient.invalidateQueries({ queryKey: ['trip-activity', tripId] });
  };
}

type Transfer = CurrencySummary['suggestedTransfers'][number] & { currency: CurrencySummary['currency'] };

/** One ledger per currency. Totals in different currencies are shown side by side and never added up. */
function CurrencyBlock({
  block,
  names,
  myId,
  readOnly,
  onSettle,
}: {
  block: CurrencySummary;
  names: (id: string) => string;
  myId: string;
  readOnly: boolean;
  onSettle: (t: Transfer) => void;
}) {
  const people = Object.keys(block.balances).filter((id) => block.paid[id] || block.owed[id] || block.balances[id]);
  const mine = block.balances[myId] ?? 0;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink-900/8 bg-sand-100/60 px-5 py-4 sm:px-6">
        <div>
          <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Total spent in {block.currency}</p>
          <p className="text-2xl font-bold text-ink-950">{money(block.totalMinor, block.currency)}</p>
        </div>
        <p
          className={cn(
            'rounded-full px-3 py-1 text-sm font-semibold',
            mine > 0
              ? 'bg-emerald-100 text-emerald-800'
              : mine < 0
                ? 'bg-coral-100 text-coral-700'
                : 'bg-ink-100 text-ink-700',
          )}
        >
          {mine > 0
            ? `You are owed ${money(mine, block.currency)}`
            : mine < 0
              ? `You owe ${money(-mine, block.currency)}`
              : 'You are all square'}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[26rem] text-sm">
          <caption className="sr-only">Contributions and balances in {block.currency}</caption>
          <thead>
            <tr className="text-left text-xs tracking-wide text-ink-500 uppercase">
              <th scope="col" className="px-5 py-3 font-semibold sm:px-6">
                Traveller
              </th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">
                Paid
              </th>
              <th scope="col" className="px-3 py-3 text-right font-semibold">
                Share
              </th>
              <th scope="col" className="px-5 py-3 text-right font-semibold sm:px-6">
                Balance
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {people.map((id) => {
              const balance = block.balances[id] ?? 0;
              return (
                <tr key={id}>
                  <th scope="row" className="px-5 py-3 text-left font-semibold text-ink-950 sm:px-6">
                    {names(id)}
                    {id === myId && <span className="font-normal text-ink-500"> (you)</span>}
                  </th>
                  <td className="px-3 py-3 text-right text-ink-700">{money(block.paid[id] ?? 0, block.currency)}</td>
                  <td className="px-3 py-3 text-right text-ink-700">{money(block.owed[id] ?? 0, block.currency)}</td>
                  <td
                    className={cn(
                      'px-5 py-3 text-right font-semibold sm:px-6',
                      balance > 0 ? 'text-emerald-700' : balance < 0 ? 'text-coral-700' : 'text-ink-600',
                    )}
                  >
                    {balance > 0
                      ? `+${money(balance, block.currency)}`
                      : balance < 0
                        ? `−${money(-balance, block.currency)}`
                        : 'Settled'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="border-t border-ink-900/8 px-5 py-4 sm:px-6">
        <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink-950">
          <Scale className="size-4 text-brand-700" aria-hidden />
          Suggested settlements
        </h3>
        {block.suggestedTransfers.length === 0 ? (
          <p className="text-sm text-ink-600">Nobody owes anything in {block.currency}.</p>
        ) : (
          <ul className="space-y-2">
            {block.suggestedTransfers.map((t) => (
              <li
                key={`${t.from}-${t.to}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sand-100/70 px-3.5 py-2.5 text-sm"
              >
                <span className="flex flex-wrap items-center gap-1.5 text-ink-800">
                  <span className="font-semibold">{names(t.from)}</span>
                  <ArrowRight className="size-4 text-ink-400" aria-label="pays" />
                  <span className="font-semibold">{names(t.to)}</span>
                  <span className="font-bold text-ink-950">{money(t.amountMinor, block.currency)}</span>
                </span>
                {!readOnly && (
                  <Button size="sm" variant="outline" onClick={() => onSettle({ ...t, currency: block.currency })}>
                    Mark as settled
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function ExpenseRow({
  expense,
  myId,
  names,
  readOnly,
  onEdit,
  onDelete,
  onToggle,
  toggling,
}: {
  expense: ExpenseDTO;
  myId: string;
  names: (id: string) => string;
  readOnly: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: () => void;
  toggling: boolean;
}) {
  const e = expense;
  const myShare = e.shares.find((s) => s.user === myId);
  const settled = e.settlementStatus === 'SETTLED';
  return (
    <li className={cn('rounded-2xl border border-ink-900/8 bg-white p-4', settled && 'bg-ink-50/60')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-ink-950">{e.description}</h3>
            <Badge>{EXPENSE_CATEGORY_LABELS[e.category]}</Badge>
            {settled && (
              <Badge tone="success" icon={CheckCircle2}>
                Settled
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-ink-600">
            {formatDate(e.date)} · paid by{' '}
            <span className="font-medium text-ink-800">{e.payer.id === myId ? 'you' : e.payer.name}</span> ·{' '}
            {SPLIT_METHOD_LABELS[e.splitMethod].toLowerCase()}
          </p>
          <p className="mt-1 text-xs text-ink-500">
            {e.shares.map((s) => `${names(s.user)} ${money(s.amountMinor, e.currency)}`).join(' · ')}
          </p>
          {e.notes && <p className="mt-2 text-sm text-ink-700">{e.notes}</p>}
        </div>
        <div className="text-right">
          <p className="text-lg font-bold text-ink-950">{money(e.amountMinor, e.currency)}</p>
          {myShare && <p className="text-xs text-ink-500">Your share {money(myShare.amountMinor, e.currency)}</p>}
        </div>
      </div>
      {!readOnly && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-1 border-t border-ink-900/8 pt-2">
          <Button
            variant="ghost"
            size="sm"
            loading={toggling}
            onClick={onToggle}
            leftIcon={
              settled ? <RotateCcw className="size-4" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />
            }
          >
            {settled ? 'Mark as not settled' : 'Mark as settled'}
          </Button>
          <IconButton label={`Edit "${e.description}"`} onClick={onEdit}>
            <Pencil className="size-4" aria-hidden />
          </IconButton>
          <IconButton label={`Delete "${e.description}"`} tone="danger" onClick={onDelete}>
            <Trash2 className="size-4" aria-hidden />
          </IconButton>
        </div>
      )}
    </li>
  );
}

type Dialog =
  | { kind: 'add' }
  | { kind: 'edit'; expense: ExpenseDTO }
  | { kind: 'delete'; expense: ExpenseDTO }
  | { kind: 'settle'; transfer: Transfer }
  | { kind: 'unsettle'; settlement: SettlementDTO }
  | null;

export default function ExpensesPage() {
  const { tripId = '' } = useParams();
  const me = useMe();
  const toast = useToast();
  const refresh = useRefresh(tripId);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);

  const tripQuery = useQuery({ queryKey: qk.trip(tripId), queryFn: () => api.get<TripDTO>(`/trips/${tripId}`) });
  const trip = tripQuery.data;
  const isMember = trip?.myMembershipStatus === 'ACTIVE';
  const summary = useQuery({
    queryKey: qk.expenseSummary(tripId),
    queryFn: () => api.get<ExpenseSummaryDTO>(`/expenses/${tripId}/summary`),
    enabled: isMember,
  });
  const list = useQuery({
    queryKey: qk.expenses(tripId, page),
    queryFn: () => api.getPage<ExpenseDTO>(`/expenses/${tripId}`, { page, limit: 10 }),
    enabled: isMember,
    placeholderData: (prev) => prev,
  });
  useTitle(trip ? `Expenses · ${trip.title}` : 'Expenses');

  const done = (res: { message: string }) => {
    toast.success(res.message);
    refresh();
    close();
  };
  const save = useMutation({
    mutationFn: (payload: ExpensePayload) =>
      dialog?.kind === 'edit'
        ? api.put(`/expenses/${tripId}/${dialog.expense.id}`, payload)
        : api.post(`/expenses/${tripId}`, payload),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/expenses/${tripId}/${id}`),
    onSuccess: done,
    onError: (e) => toast.error(e),
  });
  const toggle = useMutation({
    mutationFn: (e: ExpenseDTO) =>
      api.patch(`/expenses/${tripId}/${e.id}/settled`, { settled: e.settlementStatus !== 'SETTLED' }),
    onSuccess: (res) => {
      toast.success(res.message);
      refresh();
    },
    onError: (e) => toast.error(e),
  });
  const settle = useMutation({
    mutationFn: (t: Transfer) =>
      api.post(`/expenses/${tripId}/settlements`, {
        from: t.from,
        to: t.to,
        amountMinor: t.amountMinor,
        currency: t.currency,
        note: '',
      }),
    onSuccess: done,
    onError: (e) => toast.error(e),
  });
  const unsettle = useMutation({
    mutationFn: (id: string) => api.delete(`/expenses/${tripId}/settlements/${id}`),
    onSuccess: done,
    onError: (e) => toast.error(e),
  });

  if (tripQuery.isLoading) return <PageSkeleton />;
  if (tripQuery.isError || !trip)
    return <ErrorState error={tripQuery.error} onRetry={() => void tripQuery.refetch()} />;
  const back = { to: `/trips/${trip.id}`, label: trip.title };
  if (!isMember) {
    return (
      <div>
        <PageHeader back={back} title="Expenses" />
        <EmptyState
          icon={Lock}
          title="Expenses are private to trip members"
          description="Only people on this trip can see or change its shared costs."
          action={<ButtonLink to={back.to}>Back to trip</ButtonLink>}
        />
      </div>
    );
  }

  const readOnly = trip.status === 'CANCELLED';
  const members: PublicUser[] = (trip.members ?? []).filter((m) => m.status === 'ACTIVE').map((m) => m.user);
  const nameMap = new Map<string, string>([...(summary.data?.members ?? []), ...members].map((u) => [u.id, u.name]));
  const names = (id: string) => (id === me.id ? 'You' : (nameMap.get(id) ?? 'Former member'));
  const openDialog = () => {
    save.reset();
    setDialog({ kind: 'add' });
  };

  return (
    <div>
      <PageHeader
        back={back}
        title="Expenses"
        subtitle="Track shared costs and see who owes whom. Splits are calculated on our servers to the exact minor unit."
        actions={
          !readOnly && (
            <Button onClick={openDialog} leftIcon={<Plus className="size-4" aria-hidden />}>
              Add expense
            </Button>
          )
        }
      />
      <div className="mb-6 space-y-3">
        {readOnly && (
          <Notice tone="warning" icon={Lock} title="Read-only">
            This trip was cancelled, so its expenses can no longer be changed.
          </Notice>
        )}
        <Notice tone="info" icon={Info}>
          WanderMatch only keeps the record. It does not process payments — settle up directly with each other, then
          mark it here.
        </Notice>
      </div>

      <div className="stagger grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-8 lg:col-span-2">
          <section aria-labelledby="balances-heading">
            <h2 id="balances-heading" className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <CircleDollarSign className="size-5 text-brand-700" aria-hidden />
              Totals and balances
            </h2>
            {summary.isLoading ? (
              <Skeleton className="h-64" />
            ) : summary.isError ? (
              <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
            ) : summary.data!.currencies.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-ink-200 px-4 py-6 text-sm text-ink-600">
                Balances appear here once the first expense is added.
              </p>
            ) : (
              <div className="space-y-5">
                {summary.data!.currencies.length > 1 && (
                  <p className="text-sm text-ink-600">
                    This trip has expenses in {summary.data!.currencies.length} currencies. Each is tracked separately —
                    amounts are never converted or combined.
                  </p>
                )}
                {summary.data!.currencies.map((block) => (
                  <CurrencyBlock
                    key={block.currency}
                    block={block}
                    names={names}
                    myId={me.id}
                    readOnly={readOnly}
                    onSettle={(transfer) => setDialog({ kind: 'settle', transfer })}
                  />
                ))}
              </div>
            )}
          </section>

          <section aria-labelledby="expenses-heading">
            <h2 id="expenses-heading" className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <Receipt className="size-5 text-brand-700" aria-hidden />
              All expenses
              {list.data && <span className="text-sm font-normal text-ink-500">{list.data.meta.total}</span>}
            </h2>
            {list.isLoading ? (
              <ListSkeleton rows={3} />
            ) : list.isError ? (
              <ErrorState error={list.error} onRetry={() => void list.refetch()} />
            ) : list.data!.items.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title="No expenses yet"
                description="Add the first shared cost — a stay, a cab, a dinner — and choose how to split it."
                action={!readOnly && <Button onClick={openDialog}>Add the first expense</Button>}
              />
            ) : (
              <>
                <ul className="space-y-3">
                  {list.data!.items.map((e) => (
                    <ExpenseRow
                      key={e.id}
                      expense={e}
                      myId={me.id}
                      names={names}
                      readOnly={readOnly}
                      toggling={toggle.isPending && toggle.variables?.id === e.id}
                      onToggle={() => toggle.mutate(e)}
                      onEdit={() => {
                        save.reset();
                        setDialog({ kind: 'edit', expense: e });
                      }}
                      onDelete={() => setDialog({ kind: 'delete', expense: e })}
                    />
                  ))}
                </ul>
                <Pagination meta={list.data!.meta} onPage={setPage} />
              </>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <Card className="p-5 sm:p-6">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <HandCoins className="size-5 text-brand-700" aria-hidden />
              Recorded settlements
            </h2>
            {summary.isLoading ? (
              <Skeleton className="h-16" />
            ) : !summary.data?.settlements.length ? (
              <p className="text-sm text-ink-600">
                None yet. When someone pays another member back, mark the suggested settlement as settled.
              </p>
            ) : (
              <ul className="space-y-3">
                {summary.data.settlements.map((s) => (
                  <li key={s.id} className="flex items-start justify-between gap-2 text-sm">
                    <p className="leading-5 text-ink-700">
                      <span className="font-semibold text-ink-950">{names(s.from)}</span> →{' '}
                      <span className="font-semibold text-ink-950">{names(s.to)}</span>
                      <span className="block font-bold text-ink-950">{money(s.amountMinor, s.currency)}</span>
                      <span className="block text-xs text-ink-500">
                        Recorded by {names(s.recordedBy).toLowerCase() === 'you' ? 'you' : names(s.recordedBy)}{' '}
                        {timeAgo(s.createdAt)}
                      </span>
                    </p>
                    {!readOnly && (
                      <IconButton
                        label={`Remove settlement of ${money(s.amountMinor, s.currency)}`}
                        tone="danger"
                        onClick={() => setDialog({ kind: 'unsettle', settlement: s })}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </IconButton>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <ActivityHistory
            tripId={trip.id}
            area="EXPENSES"
            title="Expense history"
            emptyText="Every change to expenses is logged here."
          />
        </aside>
      </div>

      {(dialog?.kind === 'add' || dialog?.kind === 'edit') && (
        <Modal
          open
          onClose={close}
          size="lg"
          title={dialog.kind === 'edit' ? 'Edit expense' : 'Add expense'}
          description="Only current trip members can pay or share an expense."
        >
          <ExpenseForm
            members={members}
            defaultCurrency={trip.currency}
            defaultPayer={me.id}
            initial={dialog.kind === 'edit' ? dialog.expense : null}
            onSubmit={(payload) => save.mutate(payload)}
            onCancel={close}
            submitting={save.isPending}
            serverError={save.isError ? errorMessage(save.error) : null}
          />
        </Modal>
      )}
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        onClose={close}
        onConfirm={() => dialog?.kind === 'delete' && remove.mutate(dialog.expense.id)}
        loading={remove.isPending}
        title={`Delete "${dialog?.kind === 'delete' ? dialog.expense.description : ''}"?`}
        description="Balances are recalculated for everyone. The deletion stays in the expense history."
        confirmLabel="Delete expense"
        cancelLabel="Keep"
      />
      <ConfirmDialog
        open={dialog?.kind === 'settle'}
        onClose={close}
        onConfirm={() => dialog?.kind === 'settle' && settle.mutate(dialog.transfer)}
        loading={settle.isPending}
        variant="primary"
        title="Mark this as settled?"
        description={
          dialog?.kind === 'settle'
            ? `This records that ${names(dialog.transfer.from)} paid ${names(dialog.transfer.to)} ${money(dialog.transfer.amountMinor, dialog.transfer.currency)}. It only updates the record — no money moves through WanderMatch.`
            : undefined
        }
        confirmLabel="Record settlement"
      />
      <ConfirmDialog
        open={dialog?.kind === 'unsettle'}
        onClose={close}
        onConfirm={() => dialog?.kind === 'unsettle' && unsettle.mutate(dialog.settlement.id)}
        loading={unsettle.isPending}
        title="Remove this settlement record?"
        description="The amount goes back into the outstanding balances."
        confirmLabel="Remove record"
        cancelLabel="Keep"
      />
    </div>
  );
}
