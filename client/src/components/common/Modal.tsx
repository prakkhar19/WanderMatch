import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/format';
import { Button, IconButton, type ButtonVariant } from './Button';

/**
 * Accessible modal built on the native <dialog> element: the browser provides
 * the focus trap, Escape-to-close, inert background and focus restoration.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  // Remember what opened the dialog so keyboard focus can go back there afterwards.
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const dialog = ref.current;
    const active = document.activeElement;
    // Never record something inside the dialog itself as the opener (effects can run twice in development).
    if (active instanceof HTMLElement && !dialog?.contains(active)) opener.current = active;
    if (dialog && !dialog.open) dialog.showModal();
    // Start on the first field (or first action) rather than on the close button.
    const first = dialog?.querySelector<HTMLElement>(
      '[data-autofocus], [data-dialog-body] input:not([type=hidden]), [data-dialog-body] select, [data-dialog-body] textarea, [data-dialog-footer] button:last-of-type',
    );
    first?.focus({ preventScroll: true });
    return () => {
      const target = opener.current;
      if (target && document.contains(target)) target.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={cn(
        'm-auto w-[calc(100%-2rem)] animate-pop rounded-[2rem] border-0 bg-white p-0 text-ink-800 shadow-lift backdrop:animate-fade-in',
        size === 'sm' && 'max-w-md',
        size === 'md' && 'max-w-lg',
        size === 'lg' && 'max-w-2xl',
      )}
    >
      <div className="flex max-h-[85vh] flex-col">
        <div className="flex items-start justify-between gap-4 px-6 pt-6">
          <div>
            <h2 id={titleId} className="font-display text-2xl font-bold">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-1.5 text-sm leading-6 text-ink-600">
                {description}
              </p>
            )}
          </div>
          <IconButton label="Close dialog" onClick={onClose} className="-mt-1.5 -mr-2">
            <X className="size-5" aria-hidden />
          </IconButton>
        </div>
        {children && (
          <div data-dialog-body className="overflow-y-auto px-6 py-5">
            {children}
          </div>
        )}
        {footer && (
          <div className="flex flex-col-reverse gap-2.5 border-t border-ink-100 px-6 py-4 sm:flex-row sm:justify-end">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}

/** Confirmation for destructive or hard-to-undo actions. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ButtonVariant;
  loading?: boolean;
  children?: ReactNode;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={variant} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
