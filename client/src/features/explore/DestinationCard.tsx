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
    <Card interactive className="relative flex h-full flex-col overflow-hidden">
      <Link to={`/destinations/${d.slug}`} className="flex h-full flex-col rounded-[var(--radius-card)]">
        <div className="relative">
          <SafeImage
            src={sized(d.imageUrl, 640)}
            alt={d.imageAlt || `${d.name}, ${d.country}`}
            label={d.name}
            className="h-44 w-full"
          />
          {d.popular && (
            <Badge tone="dark" icon={Star} className="absolute top-3 left-3">
              Popular
            </Badge>
          )}
        </div>
        <div className="flex flex-1 flex-col p-5">
          <h3 className="text-lg font-semibold">{d.name}</h3>
          <p className="text-sm text-ink-600">{d.region === d.name ? d.country : `${d.region}, ${d.country}`}</p>
          <p className="mt-2 line-clamp-2 text-sm leading-6 text-ink-700">{d.tagline}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {d.interests.slice(0, 3).map((i) => (
              <Badge key={i}>{INTEREST_LABELS[i]}</Badge>
            ))}
          </div>
          <p className="mt-auto pt-4 text-xs text-ink-500">
            From about{' '}
            <span className="font-semibold text-ink-800">{money(d.estimatedDailyBudget.budget, d.budgetCurrency)}</span>{' '}
            / day · estimate
          </p>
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
