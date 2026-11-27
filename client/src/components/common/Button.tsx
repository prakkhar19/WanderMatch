import { Loader2 } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cn } from '@/lib/format';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'coral' | 'white';
export type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-[-0.01em] whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] select-none disabled:cursor-not-allowed disabled:opacity-45 hover:scale-[1.03] active:scale-[0.97] disabled:hover:scale-100';
const variants: Record<ButtonVariant, string> = {
  primary: 'bg-ink-900 text-white shadow-[0_8px_24px_-10px_rgb(0_0_0/0.5)] hover:bg-ink-950',
  secondary: 'bg-brand-600 text-white shadow-[0_8px_24px_-10px_rgb(0_113_227/0.7)] hover:bg-brand-500',
  outline: 'bg-white text-ink-900 ring-1 ring-inset ring-ink-900/12 hover:ring-ink-900/30',
  ghost: 'text-ink-700 hover:bg-ink-900/6 hover:text-ink-900 hover:scale-100',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  coral: 'bg-coral-600 text-white hover:bg-coral-700',
  white: 'bg-white text-ink-900 shadow-[0_8px_30px_-10px_rgb(0_0_0/0.45)] hover:bg-white',
};
const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-4 text-[13px]',
  md: 'h-11 px-6 text-sm',
  lg: 'h-[3.25rem] px-8 text-[15px]',
};

export const buttonClass = (variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className?: string) =>
  cn(base, variants[variant], sizes[size], className);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    leftIcon,
    className,
    children,
    disabled,
    type = 'button',
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : leftIcon}
      {children}
    </button>
  );
});

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  leftIcon,
  className,
  children,
  ...rest
}: LinkProps & { variant?: ButtonVariant; size?: ButtonSize; leftIcon?: ReactNode }) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {leftIcon}
      {children}
    </Link>
  );
}

/** Square icon-only button. `label` is required so it is announced to screen readers. */
export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: 'default' | 'danger' | 'onDark' }
>(function IconButton({ label, tone = 'default', className, children, type = 'button', ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-10 shrink-0 items-center justify-center rounded-full transition disabled:opacity-50',
        tone === 'default' && 'text-ink-600 hover:bg-ink-100 hover:text-ink-900',
        tone === 'danger' && 'text-ink-500 hover:bg-red-50 hover:text-red-600',
        tone === 'onDark' && 'text-white/80 hover:bg-white/10 hover:text-white',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});
