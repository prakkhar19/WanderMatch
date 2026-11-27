import { useQuery } from '@tanstack/react-query';
import { Compass, Map, Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  CURRENCY_CODES,
  INTERESTS,
  INTEREST_LABELS,
  TRAVEL_STYLES,
  TRAVEL_STYLE_LABELS,
  toMinor,
  type CurrencyCode,
  type DestinationDTO,
  type Interest,
  type TripDTO,
} from '@wandermatch/shared';
import {
  Button,
  ButtonLink,
  CardGridSkeleton,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  Tabs,
} from '@/components/common';
import { ChipGroup, SelectField, TextField, optionsFrom } from '@/components/forms';
import { useAuth } from '@/features/auth/AuthContext';
import { TripCard } from '@/features/trips/TripCard';
import { parseAmount } from '@/features/trips/tripMeta';
import { useDebounced, useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { plural } from '@/lib/format';
import { qk } from '@/lib/queryClient';
import { DestinationCard } from './DestinationCard';

type Tab = 'destinations' | 'trips';
const INTEREST_OPTIONS = optionsFrom(INTERESTS, INTEREST_LABELS);

/** Filter state lives in the URL so searches can be shared, bookmarked and survive a refresh. */
function useFilters() {
  const [params, setParams] = useSearchParams();
  const get = (key: string) => params.get(key) ?? '';
  const set = (changes: Record<string, string | null>, resetPage = true) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        if (resetPage) next.delete('page');
        return next;
      },
      { replace: true },
    );
  };
  return { get, set, page: Math.max(1, Number(params.get('page')) || 1), params };
}

function SearchBox({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder: string;
}) {
  const [text, setText] = useState(value);
  const debounced = useDebounced(text);
  useEffect(() => {
    if (debounced !== value) onChange(debounced.trim());
    // Only push the debounced value up; `value`/`onChange` identity changes must not re-trigger it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  useEffect(() => setText(value), [value]);
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-400"
        aria-hidden
      />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        maxLength={80}
        onChange={(e) => setText(e.target.value)}
        className="h-12 w-full rounded-full border border-ink-200 bg-white pr-4 pl-12 text-[15px] text-ink-900 shadow-sm transition placeholder:text-ink-400 hover:border-ink-300 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 focus:outline-none"
      />
    </div>
  );
}

function CountrySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const countries = useQuery({
    queryKey: qk.countries,
    queryFn: () => api.get<string[]>('/destinations/countries'),
    staleTime: 60 * 60_000,
  });
  return (
    <SelectField
      label="Country"
      placeholder="Any country"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={(countries.data ?? []).map((c) => ({ value: c, label: c }))}
    />
  );
}

function DestinationsTab() {
  const { user } = useAuth();
  const f = useFilters();
  const interests = f.get('interests') ? (f.get('interests').split(',') as Interest[]) : [];
  const query = {
    q: f.get('q'),
    country: f.get('country'),
    interests,
    popular: f.get('popular') === 'true' ? 'true' : undefined,
    page: f.page,
    limit: 12,
  };
  const list = useQuery({
    queryKey: qk.destinations(query),
    queryFn: () => api.getPage<DestinationDTO>('/destinations', query),
    placeholderData: (prev) => prev,
  });
  const recommended = useQuery({
    queryKey: qk.destinations('recommended'),
    queryFn: () => api.get<DestinationDTO[]>('/destinations/recommended'),
    enabled: Boolean(user),
  });
  const filtered = Boolean(query.q || query.country || interests.length || query.popular);

  return (
    <div>
      <div className="mb-6 space-y-4 rounded-[var(--radius-card)] border border-ink-900/8 bg-white p-4 shadow-card sm:p-5">
        <div className="stagger grid gap-4 md:grid-cols-[1fr_14rem]">
          <SearchBox
            value={f.get('q')}
            onChange={(q) => f.set({ q })}
            label="Search destinations"
            placeholder="Search by place, region or country"
          />
          <CountrySelect value={f.get('country')} onChange={(country) => f.set({ country })} />
        </div>
        <ChipGroup
          label="Interests"
          optional
          options={INTEREST_OPTIONS}
          value={interests}
          onChange={(next) => f.set({ interests: next.join(',') })}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2.5 text-sm font-medium text-ink-800">
            <input
              type="checkbox"
              className="size-5 rounded-md accent-brand-600"
              checked={f.get('popular') === 'true'}
              onChange={(e) => f.set({ popular: e.target.checked ? 'true' : null })}
            />
            Popular destinations only
          </label>
          {filtered && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => f.set({ q: null, country: null, interests: null, popular: null })}
            >
              Clear filters
            </Button>
          )}
        </div>
      </div>

      {user && !filtered && f.page === 1 && recommended.data && recommended.data.length > 0 && (
        <section aria-labelledby="recommended-heading" className="mb-10">
          <h2 id="recommended-heading" className="mb-1 flex items-center gap-2 text-xl font-semibold">
            <Sparkles className="size-5 text-coral-500" aria-hidden />
            Recommended for you
          </h2>
          <p className="mb-4 text-sm text-ink-600">Based on the interests in your profile.</p>
          <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {recommended.data.slice(0, 3).map((d) => (
              <DestinationCard key={d.id} destination={d} />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="all-destinations-heading">
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <h2 id="all-destinations-heading" className="text-xl font-semibold">
            {filtered ? 'Matching destinations' : 'All destinations'}
          </h2>
          {list.data && (
            <p className="text-sm text-ink-600" role="status">
              {plural(list.data.meta.total, 'destination')}
            </p>
          )}
        </div>
        {list.isLoading ? (
          <CardGridSkeleton />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : list.data!.items.length === 0 ? (
          <EmptyState
            icon={Compass}
            title="No destinations match those filters"
            description="Try a different search term or remove a filter."
            action={
              <Button onClick={() => f.set({ q: null, country: null, interests: null, popular: null })}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <>
            <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {list.data!.items.map((d) => (
                <DestinationCard key={d.id} destination={d} />
              ))}
            </div>
            <Pagination meta={list.data!.meta} onPage={(page) => f.set({ page: String(page) }, false)} />
          </>
        )}
      </section>
    </div>
  );
}

function TripsTab() {
  const { user } = useAuth();
  const f = useFilters();
  const [showFilters, setShowFilters] = useState(false);
  const interests = f.get('interests') ? (f.get('interests').split(',') as Interest[]) : [];
  const currency = (
    CURRENCY_CODES.includes(f.get('currency') as CurrencyCode) ? f.get('currency') : 'INR'
  ) as CurrencyCode;
  const budget = parseAmount(f.get('budget'));
  const groupSize = Number(f.get('groupSize')) || undefined;
  const query = {
    q: f.get('q'),
    country: f.get('country'),
    from: f.get('from'),
    to: f.get('to'),
    style: f.get('style'),
    type: f.get('type'),
    interests,
    groupSize,
    ...(budget != null && budget > 0 ? { budgetMaxMinor: toMinor(budget, currency), currency } : {}),
    page: f.page,
    limit: 12,
  };
  const list = useQuery({
    queryKey: qk.discover(query),
    queryFn: () => api.getPage<TripDTO>('/trips/discover', query),
    placeholderData: (prev) => prev,
  });
  const active = ['country', 'from', 'to', 'style', 'type', 'interests', 'groupSize', 'budget'].filter((k) =>
    f.get(k),
  ).length;
  const clear = () =>
    f.set({
      q: null,
      country: null,
      from: null,
      to: null,
      style: null,
      type: null,
      interests: null,
      groupSize: null,
      budget: null,
      currency: null,
    });
  const dateError =
    f.get('from') && f.get('to') && f.get('to') < f.get('from')
      ? 'The end of the window is before its start'
      : undefined;

  return (
    <div>
      <div className="mb-6 rounded-[var(--radius-card)] border border-ink-900/8 bg-white p-4 shadow-card sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex-1">
            <SearchBox
              value={f.get('q')}
              onChange={(q) => f.set({ q })}
              label="Search public trips"
              placeholder="Search by destination, country or trip name"
            />
          </div>
          <Button
            variant="outline"
            size="lg"
            aria-expanded={showFilters}
            aria-controls="trip-filters"
            onClick={() => setShowFilters((v) => !v)}
            leftIcon={<SlidersHorizontal className="size-4" aria-hidden />}
          >
            Filters{active ? ` (${active})` : ''}
          </Button>
        </div>
        {showFilters && (
          <div id="trip-filters" className="mt-5 animate-fade-in space-y-5 border-t border-ink-900/8 pt-5">
            <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <CountrySelect value={f.get('country')} onChange={(country) => f.set({ country })} />
              <TextField
                label="Travelling from"
                optional
                type="date"
                value={f.get('from')}
                onChange={(e) => f.set({ from: e.target.value })}
              />
              <TextField
                label="Travelling until"
                optional
                type="date"
                value={f.get('to')}
                min={f.get('from') || undefined}
                error={dateError}
                onChange={(e) => f.set({ to: e.target.value })}
              />
              <SelectField
                label="Trip type"
                placeholder="Solo or group"
                value={f.get('type')}
                onChange={(e) => f.set({ type: e.target.value })}
                options={[
                  { value: 'SOLO', label: 'Solo' },
                  { value: 'GROUP', label: 'Group' },
                ]}
              />
              <SelectField
                label="Travel style"
                placeholder="Any style"
                value={f.get('style')}
                onChange={(e) => f.set({ style: e.target.value })}
                options={optionsFrom(TRAVEL_STYLES, TRAVEL_STYLE_LABELS)}
              />
              <TextField
                label="Largest group size"
                optional
                type="number"
                min={1}
                max={20}
                inputMode="numeric"
                value={f.get('groupSize')}
                onChange={(e) => f.set({ groupSize: e.target.value })}
              />
              <TextField
                label="Maximum budget per person"
                optional
                inputMode="decimal"
                placeholder="e.g. 40000"
                value={f.get('budget')}
                onChange={(e) => f.set({ budget: e.target.value })}
                hint="Budgets are only compared within the chosen currency — trips priced in other currencies are left out."
              />
              <SelectField
                label="Budget currency"
                value={currency}
                onChange={(e) => f.set({ currency: e.target.value })}
                options={CURRENCY_CODES.map((c) => ({ value: c, label: c }))}
              />
            </div>
            <ChipGroup
              label="Interests"
              optional
              options={INTEREST_OPTIONS}
              value={interests}
              onChange={(next) => f.set({ interests: next.join(',') })}
            />
            {(active > 0 || f.get('q')) && (
              <Button variant="ghost" size="sm" onClick={clear}>
                Clear all filters
              </Button>
            )}
          </div>
        )}
      </div>

      {list.data && (
        <p className="mb-4 text-sm text-ink-600" role="status">
          {plural(list.data.meta.total, 'public trip')} found
        </p>
      )}
      {list.isLoading ? (
        <CardGridSkeleton />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data!.items.length === 0 ? (
        <EmptyState
          icon={Map}
          title={active || f.get('q') ? 'No public trips match those filters' : 'No public trips yet'}
          description={
            active || f.get('q')
              ? 'Widen your dates or remove a filter to see more.'
              : 'Be the first to share a trip others can discover.'
          }
          action={
            active || f.get('q') ? (
              <Button onClick={clear}>Clear filters</Button>
            ) : (
              <ButtonLink to={user ? '/trips/create' : '/register'}>
                {user ? 'Create a trip' : 'Join to create a trip'}
              </ButtonLink>
            )
          }
        />
      ) : (
        <>
          <h2 className="sr-only">Public trips</h2>
          <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {list.data!.items.map((t) => (
              <TripCard key={t.id} trip={t} />
            ))}
          </div>
          <Pagination meta={list.data!.meta} onPage={(page) => f.set({ page: String(page) }, false)} />
        </>
      )}
      {!user && (
        <p className="mt-8 text-center text-sm text-ink-600">
          Trip details are available to members.{' '}
          <Link to="/register" className="font-semibold text-brand-700 underline underline-offset-2">
            Join free
          </Link>{' '}
          to open a trip, save it or plan your own.
        </p>
      )}
    </div>
  );
}

export default function ExplorePage() {
  useTitle('Explore');
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'trips' ? 'trips' : 'destinations';
  return (
    <div>
      <PageHeader
        title="Explore"
        subtitle="Find somewhere new, or see the trips other travellers have opened up to the community."
      />
      <Tabs<Tab>
        label="Explore sections"
        value={tab}
        onChange={(next) => setParams(next === 'trips' ? { tab: 'trips' } : {}, { replace: true })}
        items={[
          { id: 'destinations', label: 'Destinations' },
          { id: 'trips', label: 'Public trips' },
        ]}
      />
      <div role="tabpanel" aria-label={tab === 'trips' ? 'Public trips' : 'Destinations'}>
        {tab === 'trips' ? <TripsTab /> : <DestinationsTab />}
      </div>
    </div>
  );
}
