import { Check } from 'lucide-react';
import type { Compatibility, CompatibilityBreakdown as Breakdown } from '@wandermatch/shared';
import { useInView } from '@/components/common';
import { cn } from '@/lib/format';

const FACTORS: { key: keyof Breakdown; label: string }[] = [
  { key: 'destination', label: 'Destination' },
  { key: 'dates', label: 'Dates' },
  { key: 'interests', label: 'Shared interests' },
  { key: 'budget', label: 'Budget' },
  { key: 'travelStyle', label: 'Travel style' },
];

/** Compatibility score as a large figure with a gradient meter that fills on view. */
export function ScoreRing({ score, size = 'md' }: { score: number; size?: 'sm' | 'md' | 'lg' }) {
  const [ref, inView] = useInView<HTMLDivElement>({ threshold: 0.3 });
  const pct = Math.min(100, Math.max(0, score));
  return (
    <div
      ref={ref}
      className={cn('inline-flex shrink-0 flex-col', size === 'lg' ? 'w-44' : size === 'md' ? 'w-28' : 'w-16')}
      role="img"
      aria-label={`${score}% compatible`}
    >
      <span
        className={cn(
          'font-display leading-none font-bold text-ink-900 tabular-nums',
          size === 'lg' ? 'text-8xl' : size === 'md' ? 'text-6xl' : 'text-3xl',
        )}
        aria-hidden
      >
        {score}
        <span className={cn('text-gradient', size === 'lg' ? 'text-5xl' : size === 'md' ? 'text-3xl' : 'text-base')}>
          %
        </span>
      </span>
      <span
        className={cn('overflow-hidden rounded-full bg-ink-100', size === 'sm' ? 'mt-1 h-1' : 'mt-2.5 h-1.5')}
        aria-hidden
      >
        <span
          className="bg-sunrise block h-full rounded-full transition-[width] duration-[1500ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ width: inView ? `${pct}%` : '0%' }}
        />
      </span>
      {size !== 'sm' && (
        <span className="mt-1.5 text-xs font-medium text-ink-400" aria-hidden>
          compatibility
        </span>
      )}
    </div>
  );
}

export function Explanations({ items, className }: { items: string[]; className?: string }) {
  if (!items.length) return null;
  return (
    <ul className={cn('space-y-1.5', className)} aria-label="Why you match">
      {items.map((text) => (
        <li key={text} className="flex items-start gap-2 text-sm leading-5 text-ink-700">
          <Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
          {text}
        </li>
      ))}
    </ul>
  );
}

/** Explains the score: one bar per weighted factor, plus plain-language reasons. */
export function CompatibilityBreakdown({ compatibility }: { compatibility: Compatibility }) {
  return (
    <div>
      <ul className="space-y-3.5" aria-label="Score by factor">
        {FACTORS.map(({ key, label }) => {
          const factor = compatibility.breakdown[key];
          const usable = factor.available && factor.score != null;
          const pct = usable ? Math.round((factor.score as number) * 100) : 0;
          return (
            <li key={key}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold text-ink-800">
                  {label}{' '}
                  <span className="font-normal text-ink-500">· {Math.round(factor.weight * 100)}% of score</span>
                </span>
                <span className={cn('font-semibold', usable ? 'text-ink-900' : 'text-ink-500')}>
                  {usable ? `${pct}%` : 'Not comparable'}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-ink-100" aria-hidden>
                {usable ? (
                  <div className="bg-sunrise h-full rounded-full" style={{ width: `${pct}%` }} />
                ) : (
                  <div className="h-full w-full bg-[repeating-linear-gradient(135deg,var(--color-ink-200)_0_6px,transparent_6px_12px)]" />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {!compatibility.breakdown.budget.available && (
        <p className="mt-3 text-xs leading-5 text-ink-500">
          Budgets could not be compared, so the score is based on the other factors only.
        </p>
      )}
      <Explanations items={compatibility.explanations} className="mt-5" />
    </div>
  );
}
