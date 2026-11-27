import { useEffect, useState, type ReactNode } from 'react';
import type { AccountStatus } from '@wandermatch/shared';
import { Button, FormError, Modal, type ButtonVariant, type Tone } from '@/components/common';
import { TextAreaField } from '@/components/forms';
import { cn } from '@/lib/format';

export const ACCOUNT_TONE: Record<AccountStatus, Tone> = {
  ACTIVE: 'success',
  SUSPENDED: 'warning',
  BANNED: 'danger',
  PENDING_DELETION: 'neutral',
  DELETED: 'neutral',
};
export const label = (key: string) =>
  key
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());

/** Scrollable table inside a card, with a caption for screen readers. */
export function TableCard({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-[var(--radius-card)] border border-ink-900/8 bg-white shadow-card">
      <table className="w-full min-w-[640px] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-ink-900/8 bg-ink-50 text-xs font-semibold tracking-wide text-ink-600 uppercase">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-3 whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => (
  <td className={cn('px-4 py-3 align-top', className)}>{children}</td>
);

/** Moderation actions always require a written reason; it is stored in the audit log. */
export function ReasonDialog({
  open,
  onClose,
  onSubmit,
  title,
  description,
  confirmLabel,
  variant = 'danger',
  loading,
  error,
  fieldLabel = 'Reason',
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
  title: string;
  description?: string;
  confirmLabel: string;
  variant?: ButtonVariant;
  loading?: boolean;
  error?: string | null;
  fieldLabel?: string;
}) {
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (open) setReason('');
  }, [open]);
  const valid = reason.trim().length >= 3;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant={variant} disabled={!valid} loading={loading} onClick={() => onSubmit(reason.trim())}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <TextAreaField
          label={fieldLabel}
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          hint="At least 3 characters. Recorded in the audit log."
        />
        <FormError message={error} />
      </div>
    </Modal>
  );
}

/** Horizontal bars for a categorical breakdown; values are real text, so it reads fine without the bars. */
export function BarList({
  title,
  items,
  emptyText = 'No data yet.',
  raw = false,
}: {
  title: string;
  items: { key: string; count: number }[];
  emptyText?: string;
  /** Show keys verbatim (e.g. place names) instead of humanising enum values. */ raw?: boolean;
}) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <section className="rounded-[var(--radius-card)] border border-ink-900/8 bg-white p-5 shadow-card">
      <h2 className="mb-4 text-base font-semibold">{title}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-ink-500">{emptyText}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.key}>
              <div className="mb-1 flex justify-between gap-3 text-sm">
                <span className="truncate text-ink-700">{raw ? item.key : label(item.key)}</span>
                <span className="font-semibold text-ink-950">{item.count}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-ink-100" aria-hidden>
                <div className="h-full rounded-full bg-brand-500" style={{ width: `${(item.count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_14rem]">{children}</div>;
}
