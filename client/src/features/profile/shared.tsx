import { useMutation } from '@tanstack/react-query';
import { Camera, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import {
  ACCOMMODATIONS,
  ACCOMMODATION_LABELS,
  ADVENTURE_LEVELS,
  ADVENTURE_LEVEL_LABELS,
  CURRENCIES,
  CURRENCY_CODES,
  FOOD_PREFERENCES,
  FOOD_PREFERENCE_LABELS,
  INTERESTS,
  INTEREST_LABELS,
  LANGUAGES,
  LIMITS,
  TRAVEL_STYLES,
  TRAVEL_STYLE_LABELS,
  TRIP_DURATIONS,
  TRIP_DURATION_LABELS,
  fromMinor,
  toMinor,
  type Accommodation,
  type AdventureLevel,
  type CurrencyCode,
  type FoodPreference,
  type Interest,
  type Me,
  type ProfileUpdateInput,
  type TravelStyle,
  type TripDuration,
} from '@wandermatch/shared';
import { Avatar, Button, useToast } from '@/components/common';
import { ChipGroup, SelectField, TextAreaField, TextField, optionsFrom } from '@/components/forms';
import { useAuth } from '@/features/auth/AuthContext';
import { api } from '@/lib/api';

/** Editable copy of the profile. Selects use '' for "not set"; budgets are major-unit strings. */
export interface ProfileDraft {
  name: string;
  bio: string;
  city: string;
  country: string;
  languages: string[];
  interests: Interest[];
  preferredDestinations: string;
  travelStyle: TravelStyle | '';
  tripDuration: TripDuration | '';
  accommodation: Accommodation | '';
  foodPreference: FoodPreference | '';
  adventureLevel: AdventureLevel | '';
  budgetMin: string;
  budgetMax: string;
  currency: CurrencyCode;
}
export type DraftErrors = Partial<Record<keyof ProfileDraft, string>>;
export type SectionProps = {
  draft: ProfileDraft;
  set: <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => void;
  errors: DraftErrors;
};

const amount = (minor: number | null, currency: CurrencyCode) =>
  minor == null ? '' : String(fromMinor(minor, currency));

export function draftFromMe(me: Me): ProfileDraft {
  const p = me.profile;
  return {
    name: me.name,
    bio: p.bio,
    city: p.city,
    country: p.country,
    languages: p.languages,
    interests: p.interests,
    preferredDestinations: p.preferredDestinations.join(', '),
    travelStyle: p.travelStyle ?? '',
    tripDuration: p.tripDuration ?? '',
    accommodation: p.accommodation ?? '',
    foodPreference: p.foodPreference ?? '',
    adventureLevel: p.adventureLevel ?? '',
    budgetMin: amount(p.budgetMinMinor, me.settings.currency),
    budgetMax: amount(p.budgetMaxMinor, me.settings.currency),
    currency: me.settings.currency,
  };
}

const parseAmount = (text: string): number | null | 'invalid' => {
  if (!text.trim()) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 && n <= 1_000_000_000 ? n : 'invalid';
};

/** Client-side checks that mirror the API's rules, so problems show next to the field. */
export function validateDraft(draft: ProfileDraft, fields?: (keyof ProfileDraft)[]): DraftErrors {
  const errors: DraftErrors = {};
  const name = draft.name.trim();
  if (name.length < 2) errors.name = 'Name must be at least 2 characters';
  else if (name.length > 80) errors.name = 'Name must be at most 80 characters';
  if (draft.bio.length > LIMITS.bioMax) errors.bio = `Bio must be at most ${LIMITS.bioMax} characters`;
  const destinations = splitList(draft.preferredDestinations);
  if (destinations.length > 10) errors.preferredDestinations = 'List up to 10 destinations';
  else if (destinations.some((d) => d.length < 2 || d.length > 80))
    errors.preferredDestinations = 'Each destination should be 2–80 characters';
  const min = parseAmount(draft.budgetMin);
  const max = parseAmount(draft.budgetMax);
  if (min === 'invalid') errors.budgetMin = 'Enter a valid amount';
  if (max === 'invalid') errors.budgetMax = 'Enter a valid amount';
  if (typeof min === 'number' && typeof max === 'number' && min > max)
    errors.budgetMax = 'Maximum budget cannot be less than the minimum';
  if (!fields) return errors;
  return Object.fromEntries(
    Object.entries(errors).filter(([key]) => fields.includes(key as keyof ProfileDraft)),
  ) as DraftErrors;
}

export const splitList = (text: string) =>
  text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/** Builds the PATCH /profiles/me body for the given fields only (amounts become integer minor units). */
export function payloadFromDraft(draft: ProfileDraft, fields: (keyof ProfileDraft)[]): ProfileUpdateInput {
  const body: Record<string, unknown> = {};
  const has = (k: keyof ProfileDraft) => fields.includes(k);
  if (has('name')) body.name = draft.name.trim();
  if (has('bio')) body.bio = draft.bio.trim();
  if (has('city')) body.city = draft.city.trim();
  if (has('country')) body.country = draft.country.trim();
  if (has('languages')) body.languages = draft.languages;
  if (has('interests')) body.interests = draft.interests;
  if (has('preferredDestinations')) body.preferredDestinations = splitList(draft.preferredDestinations);
  for (const key of ['travelStyle', 'tripDuration', 'accommodation', 'foodPreference', 'adventureLevel'] as const) {
    if (has(key)) body[key] = draft[key] || null;
  }
  if (has('currency')) body.currency = draft.currency;
  if (has('budgetMin')) {
    const v = parseAmount(draft.budgetMin);
    body.budgetMinMinor = typeof v === 'number' ? toMinor(v, draft.currency) : null;
  }
  if (has('budgetMax')) {
    const v = parseAmount(draft.budgetMax);
    body.budgetMaxMinor = typeof v === 'number' ? toMinor(v, draft.currency) : null;
  }
  return body as ProfileUpdateInput;
}

export const ABOUT_FIELDS: (keyof ProfileDraft)[] = ['name', 'bio', 'city', 'country', 'languages'];
export const INTEREST_FIELDS: (keyof ProfileDraft)[] = ['interests', 'preferredDestinations'];
export const STYLE_FIELDS: (keyof ProfileDraft)[] = [
  'travelStyle',
  'tripDuration',
  'accommodation',
  'foodPreference',
  'adventureLevel',
];
export const BUDGET_FIELDS: (keyof ProfileDraft)[] = ['budgetMin', 'budgetMax', 'currency'];
export const ALL_FIELDS = [...ABOUT_FIELDS, ...INTEREST_FIELDS, ...STYLE_FIELDS, ...BUDGET_FIELDS];

export const currencyOptions = CURRENCY_CODES.map((code) => ({
  value: code,
  label: `${code} — ${CURRENCIES[code].name}`,
}));

/* ---------------------------------------------------------------- avatar */

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

/** Profile photo picker. Files are checked here for a friendly message and again (by content) on the server. */
export function AvatarUploader() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('avatar', file);
      return api.upload<Me>('/profiles/me/avatar', form);
    },
    onSuccess: (res) => {
      setUser(res.data);
      toast.success(res.message);
    },
    onError: (e) => toast.error(e),
  });
  const remove = useMutation({
    mutationFn: () => api.delete<Me>('/profiles/me/avatar'),
    onSuccess: (res) => {
      setUser(res.data);
      toast.success(res.message);
    },
    onError: (e) => toast.error(e),
  });
  if (!user) return null;

  const onPick = (file: File | undefined) => {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) return toast.error('Profile photos must be JPEG, PNG or WebP images.');
    if (file.size > LIMITS.avatarMaxBytes) return toast.error('That image is too large (maximum 2 MB).');
    upload.mutate(file);
  };

  return (
    <div className="flex items-center gap-5">
      <Avatar user={user} size="xl" />
      <div>
        <p className="text-sm font-semibold text-ink-800">
          Profile photo <span className="font-normal text-ink-500">(optional)</span>
        </p>
        <p className="mt-0.5 text-xs text-ink-500">JPEG, PNG or WebP, up to 2 MB.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept={ACCEPTED.join(',')}
            className="sr-only"
            aria-label="Choose a profile photo"
            tabIndex={-1}
            onChange={(e) => {
              onPick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button
            size="sm"
            variant="outline"
            loading={upload.isPending}
            leftIcon={<Camera className="size-4" aria-hidden />}
            onClick={() => input.current?.click()}
          >
            {user.avatarUrl ? 'Change photo' : 'Upload photo'}
          </Button>
          {user.avatarUrl && (
            <Button
              size="sm"
              variant="ghost"
              loading={remove.isPending}
              leftIcon={<Trash2 className="size-4" aria-hidden />}
              onClick={() => remove.mutate()}
            >
              Remove
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- sections */

export function AboutSection({ draft, set, errors }: SectionProps) {
  return (
    <div className="space-y-5">
      <TextField
        label="Full name"
        autoComplete="name"
        value={draft.name}
        error={errors.name}
        onChange={(e) => set('name', e.target.value)}
      />
      <TextAreaField
        label="Bio"
        optional
        rows={3}
        maxLength={LIMITS.bioMax}
        value={draft.bio}
        error={errors.bio}
        hint={`${draft.bio.length}/${LIMITS.bioMax} — a line or two about how you like to travel.`}
        onChange={(e) => set('bio', e.target.value)}
      />
      <div className="stagger grid gap-5 sm:grid-cols-2">
        <TextField
          label="City"
          optional
          autoComplete="address-level2"
          maxLength={80}
          value={draft.city}
          error={errors.city}
          onChange={(e) => set('city', e.target.value)}
        />
        <TextField
          label="Country"
          optional
          autoComplete="country-name"
          maxLength={80}
          value={draft.country}
          error={errors.country}
          onChange={(e) => set('country', e.target.value)}
        />
      </div>
      <ChipGroup
        label="Languages you speak"
        optional
        max={10}
        options={LANGUAGES.map((l) => ({ value: l, label: l }))}
        value={draft.languages}
        onChange={(v) => set('languages', v)}
        error={errors.languages}
      />
    </div>
  );
}

export function InterestsSection({ draft, set, errors }: SectionProps) {
  return (
    <div className="space-y-6">
      <ChipGroup
        label="Travel interests"
        optional
        max={LIMITS.maxInterests}
        options={optionsFrom(INTERESTS, INTEREST_LABELS)}
        value={draft.interests}
        onChange={(v) => set('interests', v)}
        error={errors.interests}
        hint="Pick three or more — shared interests are a quarter of every Unknown Duo score."
      />
      <TextField
        label="Places on your list"
        optional
        placeholder="Manali, Goa, Bali"
        value={draft.preferredDestinations}
        error={errors.preferredDestinations}
        hint="Separate destinations with commas (up to 10)."
        onChange={(e) => set('preferredDestinations', e.target.value)}
      />
    </div>
  );
}

export function StyleSection({ draft, set, errors }: SectionProps) {
  return (
    <div className="space-y-6">
      <ChipGroup
        label="Travel style"
        optional
        multiple={false}
        options={optionsFrom(TRAVEL_STYLES, TRAVEL_STYLE_LABELS)}
        value={draft.travelStyle ? [draft.travelStyle] : []}
        onChange={(v) => set('travelStyle', v[0] ?? '')}
        error={errors.travelStyle}
      />
      <div className="stagger grid gap-5 sm:grid-cols-2">
        <SelectField
          label="Preferred trip length"
          optional
          placeholder="No preference"
          options={optionsFrom(TRIP_DURATIONS, TRIP_DURATION_LABELS)}
          value={draft.tripDuration}
          onChange={(e) => set('tripDuration', e.target.value as TripDuration | '')}
        />
        <SelectField
          label="Accommodation"
          optional
          placeholder="Not set"
          options={optionsFrom(ACCOMMODATIONS, ACCOMMODATION_LABELS)}
          value={draft.accommodation}
          onChange={(e) => set('accommodation', e.target.value as Accommodation | '')}
        />
        <SelectField
          label="Food preference"
          optional
          placeholder="Not set"
          options={optionsFrom(FOOD_PREFERENCES, FOOD_PREFERENCE_LABELS)}
          value={draft.foodPreference}
          onChange={(e) => set('foodPreference', e.target.value as FoodPreference | '')}
        />
        <SelectField
          label="Adventure level"
          optional
          placeholder="Not set"
          options={optionsFrom(ADVENTURE_LEVELS, ADVENTURE_LEVEL_LABELS)}
          value={draft.adventureLevel}
          onChange={(e) => set('adventureLevel', e.target.value as AdventureLevel | '')}
        />
      </div>
    </div>
  );
}

export function BudgetSection({ draft, set, errors }: SectionProps) {
  return (
    <div className="space-y-5">
      <SelectField
        label="Currency"
        options={currencyOptions}
        value={draft.currency}
        onChange={(e) => set('currency', e.target.value as CurrencyCode)}
        hint="Used as your default for budgets and new trips."
      />
      <div className="stagger grid gap-5 sm:grid-cols-2">
        <TextField
          label="Typical trip budget — from"
          optional
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          leading={draft.currency}
          value={draft.budgetMin}
          error={errors.budgetMin}
          onChange={(e) => set('budgetMin', e.target.value)}
        />
        <TextField
          label="Typical trip budget — up to"
          optional
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          leading={draft.currency}
          value={draft.budgetMax}
          error={errors.budgetMax}
          onChange={(e) => set('budgetMax', e.target.value)}
        />
      </div>
      <p className="text-xs leading-5 text-ink-500">
        Per person, for a whole trip. This is only a guide for your profile — each Unknown Duo request has its own
        budget range.
      </p>
    </div>
  );
}
