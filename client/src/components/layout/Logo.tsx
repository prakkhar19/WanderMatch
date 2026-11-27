import { Link } from 'react-router';
import { cn } from '@/lib/format';

export function Logo({ to = '/', light = false, className }: { to?: string; light?: boolean; className?: string }) {
  return (
    <Link
      to={to}
      className={cn('inline-flex items-center gap-2.5 rounded-lg', className)}
      aria-label="WanderMatch home"
    >
      <svg viewBox="0 0 64 64" className="size-9 shrink-0" aria-hidden>
        <rect width="64" height="64" rx="16" className="fill-brand-600" />
        <path d="M14 44 26 22l8 13 5-8 11 17z" fill="#fbf9f5" />
        <circle cx="46" cy="20" r="5" className="fill-coral-500" />
      </svg>
      <span className={cn('font-display text-xl font-semibold tracking-tight', light ? 'text-white' : 'text-ink-950')}>
        WanderMatch
      </span>
    </Link>
  );
}
