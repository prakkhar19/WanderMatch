import { zodResolver } from '@hookform/resolvers/zod';
import { Sparkles, User, Users } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import {
  ACCOMMODATIONS,
  ACCOMMODATION_LABELS,
  CURRENCY_CODES,
  INTERESTS,
  INTEREST_LABELS,
  ISO_DATE_RE,
  LIMITS,
  TRAVEL_STYLES,
  TRAVEL_STYLE_LABELS,
  fromMinor,
  inclusiveDays,
  parseISODate,
  toMinor,
  type CurrencyCode,
  type Interest,
  type TripDTO,
} from '@wandermatch/shared';
import { Button, Card, FormError } from '@/components/common';
import { ChipGroup, SelectField, TextAreaField, TextField, optionsFrom } from '@/components/forms';
import { cn, todayISO } from '@/lib/format';
import { parseAmount } from './tripMeta';

/**
 * Form values are what the person types (budget as text in major units). The
 * payload sent to the API is derived from them, with money converted to
 * integer minor units.
 */
const schema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Give your trip a title of at least 3 characters')
      .max(100, 'Title must be at most 100 characters'),
    description: z.string().trim().max(2000, 'Description must be at most 2000 characters'),
    destination: z.string().trim().min(2, 'Destination is required').max(80),
    country: z.string().trim().min(2, 'Country is required').max(80),
    startDate: z.string().regex(ISO_DATE_RE, 'Choose a start date'),
    endDate: z.string().regex(ISO_DATE_RE, 'Choose an end date'),
    budget: z.string().trim(),
    currency: z.enum(CURRENCY_CODES),
    type: z.enum(['SOLO', 'GROUP', 'UNKNOWN_DUO']),
    maxTravelers: z.string().trim(),
    travelStyle: z.string(),
    interests: z.array(z.enum(INTERESTS)).max(LIMITS.maxInterests),
    accommodation: z.string(),
    visibility: z.enum(['PRIVATE', 'PUBLIC']),
    status: z.enum(['DRAFT', 'OPEN']),
  })
  .superRefine((v, ctx) => {
    if (ISO_DATE_RE.test(v.startDate) && ISO_DATE_RE.test(v.endDate)) {
      const days = inclusiveDays(parseISODate(v.startDate), parseISODate(v.endDate));
      if (days < 1)
        ctx.addIssue({ code: 'custom', message: 'End date cannot be before the start date', path: ['endDate'] });
      else if (days > LIMITS.maxTripDays)
        ctx.addIssue({
          code: 'custom',
          message: `Trips can be at most ${LIMITS.maxTripDays} days long`,
          path: ['endDate'],
        });
    }
    if (v.budget && parseAmount(v.budget) == null)
      ctx.addIssue({ code: 'custom', message: 'Enter the budget as a number, for example 25000', path: ['budget'] });
    if (v.type === 'GROUP') {
      const n = Number(v.maxTravelers);
      if (!Number.isInteger(n) || n < 2 || n > LIMITS.maxTravelers)
        ctx.addIssue({
          code: 'custom',
          message: `Group trips need between 2 and ${LIMITS.maxTravelers} travellers`,
          path: ['maxTravelers'],
        });
    }
  });

export type TripFormValues = z.infer<typeof schema>;

export interface TripPayload {
  title: string;
  description: string;
  destination: string;
  country: string;
  destinationId?: string;
  startDate: string;
  endDate: string;
  budgetMinor: number | null;
  currency: CurrencyCode;
  maxTravelers: number;
  travelStyle: string | null;
  interests: Interest[];
  accommodation: string | null;
  visibility: 'PRIVATE' | 'PUBLIC';
  /** Only sent when creating — type cannot change later and status has its own controls. */
  type?: 'SOLO' | 'GROUP';
  status?: 'DRAFT' | 'OPEN';
}

export const emptyTripValues = (currency: CurrencyCode = 'INR'): TripFormValues => ({
  title: '',
  description: '',
  destination: '',
  country: '',
  startDate: '',
  endDate: '',
  budget: '',
  currency,
  type: 'SOLO',
  maxTravelers: '4',
  travelStyle: '',
  interests: [],
  accommodation: '',
  visibility: 'PRIVATE',
  status: 'OPEN',
});

export const tripToValues = (trip: TripDTO): TripFormValues => ({
  title: trip.title,
  description: trip.description,
  destination: trip.destination,
  country: trip.country,
  startDate: trip.startDate,
  endDate: trip.endDate,
  budget: trip.budgetMinor == null ? '' : String(fromMinor(trip.budgetMinor, trip.currency)),
  currency: trip.currency,
  type: trip.type,
  maxTravelers: String(trip.maxTravelers),
  travelStyle: trip.travelStyle ?? '',
  interests: trip.interests,
  accommodation: trip.accommodation ?? '',
  visibility: trip.visibility,
  status: trip.status === 'DRAFT' ? 'DRAFT' : 'OPEN',
});

const TYPES = [
  { value: 'SOLO', label: 'Solo', icon: User, text: 'Just you. Keep it private or share it for inspiration.' },
  { value: 'GROUP', label: 'Group', icon: Users, text: 'Invite friends, plan together and split costs.' },
  { value: 'UNKNOWN_DUO', label: 'Unknown Duo', icon: Sparkles, text: 'Get matched with one compatible traveller.' },
] as const;

export function TripForm({
  mode,
  initialValues,
  prefill,
  onSubmit,
  submitting,
  serverError,
  cancelTo,
}: {
  mode: 'create' | 'edit';
  initialValues: TripFormValues;
  /** A destination picked on Explore; its id is sent only while the name is left unchanged. */
  prefill?: { destinationId: string; destination: string; country: string } | null;
  onSubmit: (payload: TripPayload) => void;
  submitting?: boolean;
  serverError?: string | null;
  cancelTo: string;
}) {
  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    formState: { errors },
  } = useForm<TripFormValues>({ resolver: zodResolver(schema), defaultValues: initialValues });
  const type = watch('type');
  const startDate = watch('startDate');
  const duoTrip = mode === 'edit' && initialValues.type === 'UNKNOWN_DUO';
  const duoQuery = new URLSearchParams(
    prefill ? { destinationId: prefill.destinationId, destination: prefill.destination, country: prefill.country } : {},
  ).toString();

  const submit = handleSubmit((v) => {
    const budget = v.budget ? parseAmount(v.budget) : null;
    const samePlace = prefill && v.destination === prefill.destination && v.country === prefill.country;
    onSubmit({
      title: v.title,
      description: v.description,
      destination: v.destination,
      country: v.country,
      ...(mode === 'create' && samePlace ? { destinationId: prefill.destinationId } : {}),
      startDate: v.startDate,
      endDate: v.endDate,
      budgetMinor: budget == null ? null : toMinor(budget, v.currency),
      currency: v.currency,
      maxTravelers: v.type === 'SOLO' ? 1 : v.type === 'UNKNOWN_DUO' ? 2 : Number(v.maxTravelers),
      travelStyle: v.travelStyle || null,
      interests: v.interests,
      accommodation: v.accommodation || null,
      visibility: v.type === 'UNKNOWN_DUO' ? 'PRIVATE' : v.visibility,
      ...(mode === 'create' ? { type: v.type === 'GROUP' ? 'GROUP' : 'SOLO', status: v.status } : {}),
    });
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {mode === 'create' && (
        <Card className="p-5 sm:p-6">
          <fieldset>
            <legend className="mb-3 text-lg font-semibold">What kind of trip is this?</legend>
            <div className="stagger grid gap-3 sm:grid-cols-3">
              {TYPES.map((t) => (
                <label
                  key={t.value}
                  className={cn(
                    'relative flex cursor-pointer flex-col gap-1.5 rounded-2xl border-2 p-4 transition',
                    type === t.value
                      ? 'border-brand-600 bg-brand-50'
                      : 'border-ink-900/8 bg-white hover:border-ink-300',
                  )}
                >
                  <input type="radio" value={t.value} className="peer sr-only" {...register('type')} />
                  <span className="flex items-center gap-2 font-semibold text-ink-950">
                    <t.icon
                      className={cn('size-5', t.value === 'UNKNOWN_DUO' ? 'text-coral-600' : 'text-brand-700')}
                      aria-hidden
                    />
                    {t.label}
                  </span>
                  <span className="text-sm leading-5 text-ink-600">{t.text}</span>
                  <span
                    className="pointer-events-none absolute inset-0 rounded-2xl peer-focus-visible:ring-4 peer-focus-visible:ring-brand-500/30"
                    aria-hidden
                  />
                </label>
              ))}
            </div>
          </fieldset>
          {type === 'UNKNOWN_DUO' && (
            <div
              className="mt-4 rounded-2xl border border-coral-200 bg-coral-50 p-4 text-sm leading-6 text-ink-800"
              role="status"
            >
              <p className="font-semibold text-ink-950">Unknown Duo trips start with a matching request.</p>
              <p className="mt-1">
                Tell us your dates, budget range and interests and we will look for a compatible traveller. Your trip is
                created for you as part of that request.
              </p>
              <Link
                to={`/unknown-duo/create${duoQuery ? `?${duoQuery}` : ''}`}
                className="mt-3 inline-flex h-10 items-center gap-2 rounded-full bg-coral-600 px-5 text-sm font-semibold text-white hover:bg-coral-700"
              >
                <Sparkles className="size-4" aria-hidden />
                Start an Unknown Duo request
              </Link>
            </div>
          )}
        </Card>
      )}

      {type !== 'UNKNOWN_DUO' || mode === 'edit' ? (
        <>
          <Card className="space-y-5 p-5 sm:p-6">
            <h2 className="text-lg font-semibold">The basics</h2>
            <TextField
              label="Trip title"
              placeholder="e.g. Monsoon week in Meghalaya"
              maxLength={100}
              error={errors.title?.message}
              {...register('title')}
            />
            <div className="stagger grid gap-5 sm:grid-cols-2">
              <TextField
                label="Destination"
                placeholder="City, region or place"
                maxLength={80}
                error={errors.destination?.message}
                {...register('destination')}
              />
              <TextField
                label="Country"
                placeholder="e.g. India"
                maxLength={80}
                error={errors.country?.message}
                {...register('country')}
              />
              <TextField
                label="Start date"
                type="date"
                min={mode === 'create' ? todayISO() : undefined}
                error={errors.startDate?.message}
                {...register('startDate')}
              />
              <TextField
                label="End date"
                type="date"
                min={startDate || undefined}
                error={errors.endDate?.message}
                {...register('endDate')}
              />
            </div>
            <TextAreaField
              label="Description"
              optional
              maxLength={2000}
              placeholder="What is the plan, the pace, the vibe?"
              error={errors.description?.message}
              hint="Do not include exact accommodation addresses or contact details here."
              {...register('description')}
            />
          </Card>

          <Card className="space-y-5 p-5 sm:p-6">
            <h2 className="text-lg font-semibold">Budget and group</h2>
            <div className="stagger grid gap-5 sm:grid-cols-3">
              <TextField
                label="Budget per person"
                optional
                inputMode="decimal"
                placeholder="e.g. 25000"
                error={errors.budget?.message}
                hint="Whole-trip budget for one traveller."
                className="sm:col-span-2"
                {...register('budget')}
              />
              <SelectField
                label="Currency"
                options={CURRENCY_CODES.map((c) => ({ value: c, label: c }))}
                error={errors.currency?.message}
                {...register('currency')}
              />
            </div>
            {type === 'GROUP' && (
              <TextField
                label="Maximum travellers (including you)"
                type="number"
                min={2}
                max={LIMITS.maxTravelers}
                inputMode="numeric"
                error={errors.maxTravelers?.message}
                {...register('maxTravelers')}
              />
            )}
            {type === 'SOLO' && <p className="text-sm text-ink-600">Solo trips are for exactly one traveller.</p>}
            {duoTrip && (
              <p className="text-sm text-ink-600">
                Unknown Duo trips are for exactly two travellers and are always private.
              </p>
            )}
          </Card>

          <Card className="space-y-5 p-5 sm:p-6">
            <h2 className="text-lg font-semibold">Style and preferences</h2>
            <div className="stagger grid gap-5 sm:grid-cols-2">
              <SelectField
                label="Travel style"
                optional
                placeholder="No preference"
                options={optionsFrom(TRAVEL_STYLES, TRAVEL_STYLE_LABELS)}
                {...register('travelStyle')}
              />
              <SelectField
                label="Accommodation"
                optional
                placeholder="Not decided"
                options={optionsFrom(ACCOMMODATIONS, ACCOMMODATION_LABELS)}
                {...register('accommodation')}
              />
            </div>
            <Controller
              control={control}
              name="interests"
              render={({ field }) => (
                <ChipGroup
                  label="Interests"
                  optional
                  max={LIMITS.maxInterests}
                  options={optionsFrom(INTERESTS, INTEREST_LABELS)}
                  value={field.value}
                  onChange={(next) => setValue('interests', next, { shouldDirty: true })}
                  error={errors.interests?.message}
                />
              )}
            />
          </Card>

          {!duoTrip && (
            <Card className="space-y-5 p-5 sm:p-6">
              <h2 className="text-lg font-semibold">Who can see it</h2>
              <div className="stagger grid gap-5 sm:grid-cols-2">
                <SelectField
                  label="Visibility"
                  options={[
                    { value: 'PRIVATE', label: 'Private — only members' },
                    { value: 'PUBLIC', label: 'Public — listed in Explore' },
                  ]}
                  hint="Public trips show the summary only. Itinerary, expenses and member details stay private to members."
                  {...register('visibility')}
                />
                {mode === 'create' && (
                  <SelectField
                    label="Status"
                    options={[
                      { value: 'OPEN', label: 'Open — ready to go' },
                      { value: 'DRAFT', label: 'Draft — still working on it' },
                    ]}
                    hint="Drafts are never shown publicly."
                    {...register('status')}
                  />
                )}
              </div>
            </Card>
          )}

          <FormError message={serverError} />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Link
              to={cancelTo}
              className="inline-flex h-11 items-center justify-center rounded-full border border-ink-200 bg-white px-5 text-sm font-semibold text-ink-800 hover:bg-ink-50"
            >
              Cancel
            </Link>
            <Button type="submit" loading={submitting}>
              {mode === 'create' ? 'Create trip' : 'Save changes'}
            </Button>
          </div>
        </>
      ) : null}
    </form>
  );
}
