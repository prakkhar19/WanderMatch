import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import {
  ACCOMMODATIONS,
  ACCOMMODATION_LABELS,
  CURRENCY_CODES,
  INTERESTS,
  INTEREST_LABELS,
  LIMITS,
  TRAVEL_STYLES,
  TRAVEL_STYLE_LABELS,
  fromMinor,
  toMinor,
  type CurrencyCode,
  type Interest,
  type MatchDTO,
  type MatchRequestDTO,
} from '@wandermatch/shared';
import { Button, ButtonLink, Card, FormError, Notice, PageHeader, useToast } from '@/components/common';
import { ChipGroup, SelectField, Switch, TextAreaField, TextField, optionsFrom } from '@/components/forms';
import { useMe } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { ApiError, api, errorMessage } from '@/lib/api';
import { todayISO } from '@/lib/format';
import { VerifyRequired, useInvalidateMatching } from './shared';

const amount = z
  .string()
  .trim()
  .min(1, 'Enter an amount')
  .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), 'Enter a valid amount');

/** Form values are strings as typed; they are converted to the API's minor units on submit. */
const formSchema = z
  .object({
    destination: z.string().trim().min(2, 'Destination is required').max(80),
    country: z.string().trim().min(2, 'Country is required').max(80),
    startDate: z.string().min(1, 'Choose a start date'),
    endDate: z.string().min(1, 'Choose an end date'),
    budgetMin: amount,
    budgetMax: amount,
    currency: z.enum(CURRENCY_CODES),
    interests: z
      .array(z.enum(INTERESTS))
      .min(1, 'Pick at least one interest so we can find a compatible partner')
      .max(LIMITS.maxInterests),
    travelStyle: z.enum(TRAVEL_STYLES, { message: 'Choose your travel style' }),
    accommodation: z.enum(ACCOMMODATIONS),
    note: z.string().trim().max(300, 'Keep the note under 300 characters'),
    minOverlapDays: z
      .string()
      .refine((v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 30, 'Between 1 and 30 days'),
    expiresInDays: z.string(),
    discoverable: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.startDate && v.startDate < todayISO())
      ctx.addIssue({ code: 'custom', path: ['startDate'], message: 'Trip dates must be in the future' });
    if (v.startDate && v.endDate && v.endDate < v.startDate)
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'End date cannot be before the start date' });
    if (Number(v.budgetMin) > Number(v.budgetMax))
      ctx.addIssue({ code: 'custom', path: ['budgetMax'], message: 'Maximum budget cannot be less than the minimum' });
  });
type FormValues = z.infer<typeof formSchema>;

export default function UnknownDuoCreatePage() {
  useTitle('New Unknown Duo request');
  const me = useMe();
  const toast = useToast();
  const navigate = useNavigate();
  const invalidate = useInvalidateMatching();
  const [params] = useSearchParams();
  const destinationId = /^[a-f0-9]{24}$/i.test(params.get('destinationId') ?? '') ? params.get('destinationId') : null;
  const currency = me.settings.currency;

  const {
    register,
    control,
    handleSubmit,
    watch,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      destination: params.get('destination') ?? '',
      country: params.get('country') ?? '',
      startDate: '',
      endDate: '',
      budgetMin: me.profile.budgetMinMinor != null ? String(fromMinor(me.profile.budgetMinMinor, currency)) : '',
      budgetMax: me.profile.budgetMaxMinor != null ? String(fromMinor(me.profile.budgetMaxMinor, currency)) : '',
      currency,
      interests: me.profile.interests.slice(0, LIMITS.maxInterests),
      travelStyle: me.profile.travelStyle ?? undefined,
      accommodation: me.profile.accommodation ?? 'any',
      note: '',
      minOverlapDays: '2',
      expiresInDays: '30',
      discoverable: true,
    },
  });

  const create = useMutation({
    mutationFn: (v: FormValues) =>
      api.post<{ request: MatchRequestDTO; match: MatchDTO | null }>('/matching/requests', {
        destination: v.destination,
        country: v.country,
        // Only keep the curated destination link if the person did not retype the place.
        ...(destinationId && v.destination === (params.get('destination') ?? '') ? { destinationId } : {}),
        startDate: v.startDate,
        endDate: v.endDate,
        budgetMinMinor: toMinor(Number(v.budgetMin), v.currency as CurrencyCode),
        budgetMaxMinor: toMinor(Number(v.budgetMax), v.currency as CurrencyCode),
        currency: v.currency,
        interests: v.interests,
        travelStyle: v.travelStyle,
        accommodation: v.accommodation,
        note: v.note,
        minOverlapDays: Number(v.minOverlapDays),
        expiresInDays: Number(v.expiresInDays),
        discoverable: v.discoverable,
      }),
    onSuccess: (res) => {
      toast.success(res.message);
      invalidate();
      navigate(res.data.match ? `/matches/${res.data.match.id}` : '/unknown-duo');
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const map: Record<string, keyof FormValues> = { budgetMinMinor: 'budgetMin', budgetMaxMinor: 'budgetMax' };
        for (const e of err.errors) {
          const field = (map[e.path] ?? e.path) as keyof FormValues;
          if (field in formSchema.shape) setError(field, { message: e.message });
        }
      }
    },
  });

  if (!me.emailVerified) {
    return (
      <>
        <PageHeader back={{ to: '/unknown-duo', label: 'Unknown Duo' }} title="New Unknown Duo request" />
        <VerifyRequired feature="Unknown Duo" />
      </>
    );
  }

  const start = watch('startDate');
  return (
    <>
      <PageHeader
        back={{ to: '/unknown-duo', label: 'Unknown Duo' }}
        title="New Unknown Duo request"
        subtitle="Describe the trip you would like company for. We create a private trip for it and start looking for your most compatible partner."
      />
      <form
        noValidate
        onSubmit={handleSubmit((v) => create.mutate(v))}
        className="stagger grid gap-6 lg:grid-cols-[1fr_20rem]"
      >
        <div className="space-y-6">
          <Card className="space-y-5 p-5 sm:p-6">
            <h2 className="text-lg font-semibold">Where and when</h2>
            <div className="stagger grid gap-5 sm:grid-cols-2">
              <TextField
                label="Destination"
                placeholder="e.g. Manali"
                autoComplete="off"
                error={errors.destination?.message}
                {...register('destination')}
              />
              <TextField
                label="Country"
                placeholder="e.g. India"
                autoComplete="off"
                error={errors.country?.message}
                {...register('country')}
              />
              <TextField
                label="Start date"
                type="date"
                min={todayISO()}
                error={errors.startDate?.message}
                {...register('startDate')}
              />
              <TextField
                label="End date"
                type="date"
                min={start || todayISO()}
                error={errors.endDate?.message}
                {...register('endDate')}
              />
            </div>
            <TextField
              label="Minimum days together"
              type="number"
              inputMode="numeric"
              min={1}
              max={30}
              className="sm:max-w-xs"
              hint="We only propose travellers whose dates overlap yours by at least this many days."
              error={errors.minOverlapDays?.message}
              {...register('minOverlapDays')}
            />
          </Card>

          <Card className="space-y-5 p-5 sm:p-6">
            <h2 className="text-lg font-semibold">Budget</h2>
            <div className="stagger grid gap-5 sm:grid-cols-3">
              <SelectField
                label="Currency"
                options={CURRENCY_CODES.map((c) => ({ value: c, label: c }))}
                error={errors.currency?.message}
                {...register('currency')}
              />
              <TextField
                label="Minimum"
                inputMode="decimal"
                placeholder="20000"
                error={errors.budgetMin?.message}
                {...register('budgetMin')}
              />
              <TextField
                label="Maximum"
                inputMode="decimal"
                placeholder="40000"
                error={errors.budgetMax?.message}
                {...register('budgetMax')}
              />
            </div>
            <p className="text-xs leading-5 text-ink-500">
              Your total budget per person for the trip. Only the range is shown to potential matches.
            </p>
          </Card>

          <Card className="space-y-6 p-5 sm:p-6">
            <h2 className="text-lg font-semibold">How you like to travel</h2>
            <Controller
              control={control}
              name="interests"
              render={({ field }) => (
                <ChipGroup
                  label="Interests for this trip"
                  options={optionsFrom(INTERESTS, INTEREST_LABELS)}
                  value={field.value as Interest[]}
                  onChange={field.onChange}
                  max={LIMITS.maxInterests}
                  error={errors.interests?.message}
                />
              )}
            />
            <div className="stagger grid gap-5 sm:grid-cols-2">
              <SelectField
                label="Travel style"
                placeholder="Choose a style"
                options={optionsFrom(TRAVEL_STYLES, TRAVEL_STYLE_LABELS)}
                error={errors.travelStyle?.message}
                {...register('travelStyle')}
              />
              <SelectField
                label="Accommodation"
                options={optionsFrom(ACCOMMODATIONS, ACCOMMODATION_LABELS)}
                error={errors.accommodation?.message}
                {...register('accommodation')}
              />
            </div>
            <TextAreaField
              label="A note for your match"
              optional
              rows={3}
              maxLength={300}
              placeholder="Early starts, slow evenings, happy to share cabs…"
              hint="Shown to travellers we propose. Do not include phone numbers, social handles or where you are staying."
              error={errors.note?.message}
              {...register('note')}
            />
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="mb-1 text-lg font-semibold">Visibility</h2>
            <Controller
              control={control}
              name="discoverable"
              render={({ field }) => (
                <Switch
                  checked={field.value}
                  onChange={field.onChange}
                  label="Show me in compatible-traveller previews"
                  description="When off, you can still be matched, but you only appear to the one traveller we propose you to."
                />
              )}
            />
            <SelectField
              label="Keep searching for"
              className="mt-3 sm:max-w-xs"
              options={[
                { value: '7', label: '7 days' },
                { value: '14', label: '14 days' },
                { value: '30', label: '30 days' },
                { value: '60', label: '60 days' },
              ]}
              hint="The request closes automatically after this, or when the trip ends."
              {...register('expiresInDays')}
            />
          </Card>

          <FormError message={create.isError ? errorMessage(create.error) : null} />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" size="lg" loading={create.isPending}>
              Find my travel partner
            </Button>
            <ButtonLink to="/unknown-duo" variant="ghost" size="lg">
              Cancel
            </ButtonLink>
          </div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Notice tone="brand" icon={ShieldCheck} title="You stay in control">
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>Matches see your first name and the trip details above — never your email or contact details.</li>
              <li>Chat opens only if both of you accept.</li>
              <li>You can decline, unmatch, block or report at any time.</li>
            </ul>
            <Link to="/safety" className="mt-2 inline-block font-semibold underline">
              Read our safety guidance
            </Link>
          </Notice>
          <Card className="p-5 text-sm leading-6 text-ink-700">
            <h2 className="mb-2 font-semibold text-ink-950">How the score works</h2>
            <ul className="space-y-1">
              <li>Destination — 30%</li>
              <li>Overlapping dates — 25%</li>
              <li>Shared interests — 25%</li>
              <li>Budget — 15%</li>
              <li>Travel style — 5%</li>
            </ul>
          </Card>
        </aside>
      </form>
    </>
  );
}
