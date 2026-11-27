import { ChevronLeft, ChevronRight, ImageOff, Loader2, MapPin, type LucideIcon } from 'lucide-react';
import { useState, type HTMLAttributes, type ImgHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { PageMeta, PublicUser } from '@wandermatch/shared';
import { ApiError, assetUrl } from '@/lib/api';
import { cn, initials } from '@/lib/format';
import { Button } from './Button';

/* ------------------------------------------------------------------- Card */

export function Card({ className, interactive, ...rest }: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        'rounded-[var(--radius-card)] border border-ink-100 bg-white shadow-card',
        interactive && 'transition duration-200 hover:-translate-y-0.5 hover:shadow-lift',
        className,
      )}
      {...rest}
    />
  );
}

/* ------------------------------------------------------------------ Badge */

export type Tone = 'neutral' | 'brand' | 'coral' | 'success' | 'warning' | 'danger' | 'info' | 'dark';
const tones: Record<Tone, string> = {
  neutral: 'bg-ink-100 text-ink-700',
  brand: 'bg-brand-100 text-brand-800',
  coral: 'bg-coral-100 text-coral-700',
  success: 'bg-emerald-100 text-emerald-800',
  warning: 'bg-amber-100 text-amber-900',
  danger: 'bg-red-100 text-red-800',
  info: 'bg-sky-100 text-sky-800',
  dark: 'bg-ink-900 text-white',
};

export function Badge({
  tone = 'neutral',
  className,
  children,
  icon: Icon,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold',
        tones[tone],
        className,
      )}
    >
      {Icon && <Icon className="size-3.5" aria-hidden />}
      {children}
    </span>
  );
}

/* ----------------------------------------------------------------- Avatar */

const avatarSizes = {
  xs: 'size-7 text-[11px]',
  sm: 'size-9 text-xs',
  md: 'size-11 text-sm',
  lg: 'size-16 text-lg',
  xl: 'size-24 text-2xl',
};

export function Avatar({
  user,
  size = 'md',
  className,
}: {
  user: Pick<PublicUser, 'name' | 'avatarUrl'>;
  size?: keyof typeof avatarSizes;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = assetUrl(user.avatarUrl);
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-brand-500 to-brand-700 font-semibold text-white ring-2 ring-white',
        avatarSizes[size],
        className,
      )}
    >
      {src && !failed ? (
        <img src={src} alt="" className="size-full object-cover" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span aria-hidden>{initials(user.name)}</span>
      )}
    </span>
  );
}

/* -------------------------------------------------------------- SafeImage */

const GRADIENTS = [
  'from-brand-600 via-brand-500 to-sky-500',
  'from-ink-800 via-brand-700 to-brand-500',
  'from-coral-500 via-coral-400 to-amber-300',
  'from-sky-700 via-brand-600 to-emerald-400',
  'from-ink-900 via-ink-700 to-coral-500',
];

/**
 * An <img> that never leaves a broken-image icon behind. If the source is
 * missing or fails to load (e.g. the image CDN is unreachable) it renders a
 * branded gradient with the place name instead, so layouts stay intact.
 */
export function SafeImage({
  src,
  alt,
  label,
  className,
  imgClassName,
  ...rest
}: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  src?: string | null;
  alt: string;
  label?: string;
  imgClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  const seed = (label ?? alt).split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          'relative flex items-end overflow-hidden bg-gradient-to-br',
          GRADIENTS[seed % GRADIENTS.length],
          className,
        )}
      >
        <svg
          viewBox="0 0 400 200"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 h-2/3 w-full text-white/15"
          aria-hidden
        >
          <path fill="currentColor" d="M0 200 80 90l50 55 70-105 70 85 50-45 80 120z" />
        </svg>
        {label ? (
          <span className="relative m-4 inline-flex items-center gap-1.5 text-sm font-semibold text-white drop-shadow">
            <MapPin className="size-4" aria-hidden />
            {label}
          </span>
        ) : (
          <ImageOff className="relative m-4 size-5 text-white/70" aria-hidden />
        )}
      </div>
    );
  }
  return (
    <div className={cn('overflow-hidden bg-sand-200', className)}>
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={cn('size-full object-cover', imgClassName)}
        {...rest}
      />
    </div>
  );
}

/* ---------------------------------------------------------------- Loading */

export function Spinner({ className, label = 'Loading' }: { className?: string; label?: string }) {
  return (
    <span role="status" className="inline-flex items-center">
      <Loader2 className={cn('size-5 animate-spin text-brand-600', className)} aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-xl', className)} aria-hidden />;
}

export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-[var(--radius-card)] border border-ink-100 bg-white">
          <Skeleton className="h-44 rounded-none" />
          <div className="space-y-3 p-5">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-2xl border border-ink-100 bg-white p-4">
          <Skeleton className="size-11 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading page">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-5 w-96 max-w-full" />
      <div className="grid gap-5 md:grid-cols-3">
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}

/* ----------------------------------------------------------------- States */

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center rounded-[var(--radius-card)] border border-dashed border-ink-200 bg-white/60 px-6 py-14 text-center',
        className,
      )}
    >
      <span className="mb-4 inline-flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
        <Icon className="size-7" aria-hidden />
      </span>
      <h3 className="text-lg font-semibold">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-sm leading-6 text-ink-600">{description}</p>}
      {action && <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title,
  className,
}: {
  error?: unknown;
  onRetry?: () => void;
  title?: string;
  className?: string;
}) {
  const notFound = error instanceof ApiError && error.status === 404;
  const message =
    error instanceof ApiError ? error.message : 'Something went wrong while loading this. Please try again.';
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center rounded-[var(--radius-card)] border border-red-100 bg-red-50/60 px-6 py-12 text-center',
        className,
      )}
    >
      <h3 className="text-lg font-semibold">{title ?? (notFound ? 'We could not find that' : 'That did not load')}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-6 text-ink-700">
        {notFound ? 'It may have been removed, or you may not have access to it.' : message}
      </p>
      <div className="mt-6 flex gap-3">
        {onRetry && !notFound && (
          <Button variant="outline" onClick={onRetry}>
            Try again
          </Button>
        )}
        {notFound && (
          <Link to="/dashboard" className="text-sm font-semibold text-brand-700 underline underline-offset-2">
            Back to dashboard
          </Link>
        )}
      </div>
    </div>
  );
}

/** Inline form-level error banner. */
export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
      {message}
    </p>
  );
}

export function Notice({
  tone = 'info',
  title,
  children,
  icon: Icon,
  action,
}: {
  tone?: 'info' | 'warning' | 'success' | 'brand';
  title?: string;
  children: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  const styles = {
    info: 'border-sky-200 bg-sky-50 text-sky-950',
    warning: 'border-amber-200 bg-amber-50 text-amber-950',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-950',
    brand: 'border-brand-200 bg-brand-50 text-brand-900',
  };
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-2xl border px-4 py-3.5 text-sm sm:flex-row sm:items-center',
        styles[tone],
      )}
    >
      {Icon && <Icon className="size-5 shrink-0" aria-hidden />}
      <div className="flex-1 leading-6">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------- PageHeader */

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
  eyebrow,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string };
  eyebrow?: ReactNode;
}) {
  return (
    <header className="mb-7">
      {back && (
        <Link
          to={back.to}
          className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-ink-600 hover:text-brand-700"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {eyebrow && <div className="mb-2">{eyebrow}</div>}
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">{title}</h1>
          {subtitle && <p className="mt-2 max-w-2xl text-ink-600">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </header>
  );
}

/* ------------------------------------------------------------- Pagination */

export function Pagination({ meta, onPage }: { meta: PageMeta; onPage: (page: number) => void }) {
  if (meta.pages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-8 flex items-center justify-center gap-3">
      <Button
        variant="outline"
        size="sm"
        disabled={meta.page <= 1}
        onClick={() => onPage(meta.page - 1)}
        leftIcon={<ChevronLeft className="size-4" aria-hidden />}
      >
        Previous
      </Button>
      <span className="text-sm text-ink-600" aria-current="page">
        Page {meta.page} of {meta.pages}
      </span>
      <Button variant="outline" size="sm" disabled={meta.page >= meta.pages} onClick={() => onPage(meta.page + 1)}>
        Next
        <ChevronRight className="size-4" aria-hidden />
      </Button>
    </nav>
  );
}

/* ------------------------------------------------------------------- Tabs */

export interface TabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="mb-6 flex gap-1 overflow-x-auto rounded-full border border-ink-100 bg-white p-1 shadow-card sm:inline-flex"
    >
      {items.map((item) => (
        <button
          key={item.id}
          role="tab"
          type="button"
          aria-selected={value === item.id}
          onClick={() => onChange(item.id)}
          className={cn(
            'flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap transition',
            value === item.id ? 'bg-ink-900 text-white' : 'text-ink-600 hover:bg-ink-50 hover:text-ink-900',
          )}
        >
          {item.label}
          {item.count !== undefined && item.count > 0 && (
            <span className={cn('rounded-full px-1.5 text-xs', value === item.id ? 'bg-white/20' : 'bg-ink-100')}>
              {item.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Stats */

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  to,
  tone = 'brand',
}: {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  hint?: string;
  to?: string;
  tone?: 'brand' | 'coral' | 'ink';
}) {
  const iconTone = {
    brand: 'bg-brand-50 text-brand-700',
    coral: 'bg-coral-50 text-coral-700',
    ink: 'bg-ink-100 text-ink-700',
  }[tone];
  const body = (
    <Card interactive={Boolean(to)} className="flex h-full items-center gap-4 p-5">
      <span className={cn('inline-flex size-12 shrink-0 items-center justify-center rounded-2xl', iconTone)}>
        <Icon className="size-6" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-2xl leading-tight font-bold text-ink-950">{value}</p>
        <p className="truncate text-sm text-ink-600">{label}</p>
        {hint && <p className="mt-0.5 truncate text-xs text-ink-500">{hint}</p>}
      </div>
    </Card>
  );
  return to ? (
    <Link to={to} className="block rounded-[var(--radius-card)]">
      {body}
    </Link>
  ) : (
    body
  );
}
