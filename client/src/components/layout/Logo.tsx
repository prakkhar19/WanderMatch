import { Link } from 'react-router';
import { cn } from '@/lib/format';

/** Wordmark with a "two routes meeting" mark: two paths converging on one point. */
export function Logo({ to = '/', light = false, className }: { to?: string; light?: boolean; className?: string }) {
  return (
    <Link
      to={to}
      className={cn('group inline-flex items-center gap-2.5 rounded-full', className)}
      aria-label="WanderMatch home"
    >
      <svg
        viewBox="0 0 40 40"
        className="size-8 shrink-0 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:rotate-[14deg]"
        aria-hidden
      >
        <defs>
          <linearGradient id="wm-mark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff7a3d" />
            <stop offset="0.5" stopColor="#ff3d77" />
            <stop offset="1" stopColor="#7a5cff" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="12" fill="url(#wm-mark)" />
        <path d="M9 28C13 15 17 13 20 20" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
        <path
          d="M31 28C27 15 23 13 20 20"
          fill="none"
          stroke="#fff"
          strokeOpacity="0.72"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <circle cx="20" cy="20.5" r="3.2" fill="#fff" />
      </svg>
      <span className={cn('font-display text-[1.2rem] leading-none font-bold', light ? 'text-white' : 'text-ink-900')}>
        WanderMatch
      </span>
    </Link>
  );
}
