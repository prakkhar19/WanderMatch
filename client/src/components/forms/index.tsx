import { Check, ChevronDown } from 'lucide-react';
import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/lib/format';

const control =
  'block w-full rounded-2xl border bg-white px-4 text-[15px] text-ink-900 transition-all duration-300 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:bg-ink-50 disabled:text-ink-500';
const controlState = (invalid?: boolean) =>
  invalid ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15' : 'border-ink-900/12 hover:border-ink-900/30';

interface FieldShell {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  /** Shows "(optional)" next to the label. Required fields are the default. */
  optional?: boolean;
  hideLabel?: boolean;
  className?: string;
}

function Shell({
  id,
  label,
  error,
  hint,
  optional,
  hideLabel,
  className,
  children,
}: FieldShell & { id: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className={cn('mb-1.5 block text-[13px] font-semibold text-ink-900', hideLabel && 'sr-only')}>
        {label}
        {optional && <span className="ml-1 font-normal text-ink-500">(optional)</span>}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1.5 text-xs leading-5 text-ink-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

const describe = (id: string, error?: string, hint?: ReactNode) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

/** Labelled text input. Works directly with react-hook-form: <TextField label="Email" error={errors.email?.message} {...register('email')} /> */
export const TextField = forwardRef<
  HTMLInputElement,
  FieldShell & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> & { leading?: ReactNode; trailing?: ReactNode }
>(function TextField({ label, error, hint, optional, hideLabel, className, leading, trailing, id, ...rest }, ref) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <Shell
      id={fieldId}
      label={label}
      error={error}
      hint={hint}
      optional={optional}
      hideLabel={hideLabel}
      className={className}
    >
      <div className="relative">
        {leading && (
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-medium text-ink-500">
            {leading}
          </span>
        )}
        <input
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describe(fieldId, error, hint)}
          className={cn(
            control,
            'h-12',
            controlState(Boolean(error)),
            Boolean(leading) && 'pl-14',
            Boolean(trailing) && 'pr-11',
          )}
          {...rest}
        />
        {trailing && <span className="absolute inset-y-0 right-1.5 flex items-center">{trailing}</span>}
      </div>
    </Shell>
  );
});

export const TextAreaField = forwardRef<
  HTMLTextAreaElement,
  FieldShell & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>
>(function TextAreaField({ label, error, hint, optional, hideLabel, className, id, rows = 4, ...rest }, ref) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <Shell
      id={fieldId}
      label={label}
      error={error}
      hint={hint}
      optional={optional}
      hideLabel={hideLabel}
      className={className}
    >
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describe(fieldId, error, hint)}
        className={cn(control, 'resize-y py-2.5 leading-6', controlState(Boolean(error)))}
        {...rest}
      />
    </Shell>
  );
});

export interface Option {
  value: string;
  label: string;
}

export const SelectField = forwardRef<
  HTMLSelectElement,
  FieldShell &
    Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'> & { options: readonly Option[]; placeholder?: string }
>(function SelectField({ label, error, hint, optional, hideLabel, className, id, options, placeholder, ...rest }, ref) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <Shell
      id={fieldId}
      label={label}
      error={error}
      hint={hint}
      optional={optional}
      hideLabel={hideLabel}
      className={className}
    >
      <div className="relative">
        <select
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describe(fieldId, error, hint)}
          className={cn(control, 'h-12 appearance-none pr-10', controlState(Boolean(error)))}
          {...rest}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-ink-500"
          aria-hidden
        />
      </div>
    </Shell>
  );
});

export const Checkbox = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> & {
    label: ReactNode;
    error?: string | undefined;
    className?: string;
  }
>(function Checkbox({ label, error, className, id, ...rest }, ref) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <div className={className}>
      <div className="flex items-start gap-3">
        <input
          ref={ref}
          id={fieldId}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          className="mt-0.5 size-5 shrink-0 rounded-md border-ink-300 accent-brand-600"
          {...rest}
        />
        <label htmlFor={fieldId} className="text-sm leading-6 text-ink-700">
          {label}
        </label>
      </div>
      {error && (
        <p id={`${fieldId}-error`} role="alert" className="mt-1.5 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
});

/** Accessible on/off switch (a real checkbox underneath, so it works with keyboards and forms). */
export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <label htmlFor={id} className="min-w-0">
        <span className="block text-sm font-semibold text-ink-900">{label}</span>
        {description && <span className="mt-0.5 block text-sm leading-5 text-ink-600">{description}</span>}
      </label>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input
          id={id}
          type="checkbox"
          role="switch"
          aria-checked={checked}
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        <span className="h-6 w-11 rounded-full bg-ink-300 transition peer-checked:bg-brand-600 peer-focus-visible:ring-4 peer-focus-visible:ring-brand-500/30 peer-disabled:opacity-50" />
        <span className="absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
      </span>
    </div>
  );
}

/**
 * Selectable chips for choosing one or many options (interests, styles…).
 * Rendered as a labelled group of toggle buttons with aria-pressed.
 */
export function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  multiple = true,
  max,
  error,
  hint,
  optional,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T[];
  onChange: (next: T[]) => void;
  multiple?: boolean;
  max?: number;
  error?: string | undefined;
  hint?: ReactNode;
  optional?: boolean;
}) {
  const id = useId();
  const toggle = (v: T) => {
    if (!multiple) return onChange(value.includes(v) ? [] : [v]);
    if (value.includes(v)) return onChange(value.filter((x) => x !== v));
    if (max && value.length >= max) return;
    onChange([...value, v]);
  };
  return (
    <fieldset aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}>
      <legend className="mb-2 text-sm font-semibold text-ink-800">
        {label}
        {optional && <span className="ml-1 font-normal text-ink-500">(optional)</span>}
        {max && multiple && (
          <span className="ml-2 font-normal text-ink-500">
            {value.length}/{max}
          </span>
        )}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const active = value.includes(o.value);
          const blocked = !active && multiple && Boolean(max) && value.length >= (max ?? 0);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              disabled={blocked}
              onClick={() => toggle(o.value)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition-all duration-300 disabled:cursor-not-allowed disabled:opacity-45',
                active
                  ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
                  : 'border-ink-200 bg-white text-ink-700 hover:border-brand-400 hover:text-brand-800',
              )}
            >
              {active && <Check className="size-3.5" aria-hidden />}
              {o.label}
            </button>
          );
        })}
      </div>
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-2 text-xs text-ink-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-2 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Turns a `{ value: label }` record from the shared constants into select/chip options. */
export function optionsFrom<T extends string>(
  values: readonly T[],
  labels: Record<T, string>,
): { value: T; label: string }[] {
  return values.map((value) => ({ value, label: labels[value] }));
}
