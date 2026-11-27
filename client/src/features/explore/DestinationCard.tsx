import { Star } from 'lucide-react';
import { Link } from 'react-router';
import { INTEREST_LABELS, type DestinationDTO } from '@wandermatch/shared';
import { Badge, Card, SafeImage } from '@/components/common';
import { money } from '@/lib/format';
import { sized } from '@/lib/images';
import { SaveButton } from './SaveButton';

export function DestinationCard({ destination }: { destination: DestinationDTO }) {
  const d = destination;
  return (
    <Card interactive className="group relative flex h-full flex-col overflow-hidden">
      <Link to={`/destinations/${d.slug}`} className="flex h-full flex-col rounded-[var(--radius-card)]">
        <div className="zoom-img relative overflow-hidden">
          <SafeImage
            src={sized(d.imageUrl, 640)}
            alt={d.imageAlt || `${d.name}, ${d.country}`}
            label={d.name}
            className="h-72 w-full rounded-t-[var(--radius-card)]"
          />
          <div
            className="pointer-events-none absolute inset-0 rounded-t-[var(--radius-card)] bg-gradient-to-t from-ink-950/85 via-ink-950/10 to-transparent"
            aria-hidden
          />
          {d.popular && (
            <Badge tone="warning" icon={Star} className="absolute top-4 left-4 !bg-white/95 !text-ink-900 shadow-sm">
              Popular
            </Badge>
          )}
          <div className="absolute inset-x-0 bottom-0 p-6">
            <p className="text-[13px] font-medium text-white/75">
              {d.region === d.name ? d.country : `${d.region} · ${d.country}`}
            </p>
            <h3 className="font-display text-4xl leading-none font-bold text-white">{d.name}</h3>
          </div>
        </div>
        <div className="flex flex-1 flex-col p-4">
          <p className="line-clamp-2 text-sm leading-6 text-ink-700">{d.tagline}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {d.interests.slice(0, 3).map((i) => (
              <Badge key={i}>{INTEREST_LABELS[i]}</Badge>
            ))}
          </div>
          <div className="mt-auto pt-4">
            <p className="border-t border-ink-900/8 pt-3 text-xs text-ink-500">
              From about{' '}
              <span className="font-data font-semibold text-ink-950">
                {money(d.estimatedDailyBudget.budget, d.budgetCurrency)}
              </span>{' '}
              / day · estimate
            </p>
          </div>
        </div>
      </Link>
      {d.saved !== undefined && (
        <div className="absolute top-3 right-3">
          <SaveButton kind="DESTINATION" id={d.id} saved={d.saved} name={d.name} />
        </div>
      )}
    </Card>
  );
}
