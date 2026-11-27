import { Check } from 'lucide-react';
import type { Compatibility, CompatibilityBreakdown as Breakdown } from '@wandermatch/shared';
import { cn } from '@/lib/format';

const FACTORS: { key: keyof Breakdown; label: string }[] = [
  { key: 'destination', label: 'Destination' },
  { key: 'dates', label: 'Dates' },
  { key: 'interests', label: 'Shared interests' },
  { key: 'budget', label: 'Budget' },
  { key: 'travelStyle', label: 'Travel style' },
];

export function ScoreRing({ score, size = 'md' }: { score: number; size?: 'sm' | 'md' | 'lg' }) {
  const px = { sm: 56, md: 84, lg: 128 }[size];
  const stroke = size === 'sm' ? 6 : 8;
  const r = (px - stroke) / 2;
  const c = 2 * Math.PI * r;
  const tone = score >= 75 ? 'text-brand-600' : score >= 55 ? 'text-amber-500' : 'text-coral-500';
  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: px, height: px }}
      role="img"
      aria-label={`${score}% compatible`}
    >
      <svg width={px} height={px} className="-rotate-90" aria-hidden>
        <circle cx={px / 2} cy={px / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-ink-100" />
        <circle
          cx={px / 2}
          cy={px / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          stroke="currentColor"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(100, Math.max(0, score)) / 100)}
          className={tone}
        />
      </svg>
      <span
        className={cn(
          'absolute font-bold text-ink-950',
          size === 'lg' ? 'text-3xl' : size === 'md' ? 'text-xl' : 'text-sm',
        )}
        aria-hidden
      >
        {score}
        <span className={cn('font-semibold text-ink-500', size === 'lg' ? 'text-base' : 'text-[10px]')}>%</span>
      </span>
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
      <dl className="space-y-3.5">
        {FACTORS.map(({ key, label }) => {
          const factor = compatibility.breakdown[key];
          const usable = factor.available && factor.score != null;
          const pct = usable ? Math.round((factor.score as number) * 100) : 0;
          return (
            <div key={key}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                <dt className="font-semibold text-ink-800">
                  {label}{' '}
                  <span className="font-normal text-ink-500">· {Math.round(factor.weight * 100)}% of score</span>
                </dt>
                <dd className={cn('font-semibold', usable ? 'text-ink-900' : 'text-ink-500')}>
                  {usable ? `${pct}%` : 'Not comparable'}
                </dd>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-ink-100" aria-hidden>
                {usable ? (
                  <div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
                ) : (
                  <div className="h-full w-full bg-[repeating-linear-gradient(135deg,var(--color-ink-200)_0_6px,transparent_6px_12px)]" />
                )}
              </div>
            </div>
          );
        })}
      </dl>
      {!compatibility.breakdown.budget.available && (
        <p className="mt-3 text-xs leading-5 text-ink-500">
          Budgets could not be compared, so the score is based on the other factors only.
        </p>
      )}
      <Explanations items={compatibility.explanations} className="mt-5" />
    </div>
  );
}
