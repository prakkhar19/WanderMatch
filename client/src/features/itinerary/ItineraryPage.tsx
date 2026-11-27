import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, CalendarPlus, Clock, Lock, MapPin, Pencil, Plus, StickyNote, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import {
  ITINERARY_CATEGORIES,
  ITINERARY_CATEGORY_LABELS,
  fromMinor,
  toMinor,
  type ActivityDTO,
  type ItineraryCategory,
  type TripDTO,
} from '@wandermatch/shared';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormError,
  IconButton,
  Modal,
  Notice,
  PageHeader,
  PageSkeleton,
  useToast,
  type Tone,
} from '@/components/common';
import { SelectField, TextAreaField, TextField, optionsFrom } from '@/components/forms';
import { ActivityHistory } from '@/features/trips/ActivityHistory';
import { dayDate, parseAmount } from '@/features/trips/tripMeta';
import { useTitle } from '@/hooks';
import { ApiError, api, errorMessage } from '@/lib/api';
import { formatDate, money, plural, timeAgo } from '@/lib/format';
import { qk } from '@/lib/queryClient';

const CATEGORY_TONE: Record<ItineraryCategory, Tone> = {
  SIGHTSEEING: 'info',
  FOOD: 'coral',
  ADVENTURE: 'success',
  TRANSPORTATION: 'neutral',
  ACCOMMODATION: 'brand',
  SHOPPING: 'warning',
  RELAXATION: 'brand',
  OTHER: 'neutral',
};

interface Draft {
  day: string;
  title: string;
  category: ItineraryCategory;
  startTime: string;
  endTime: string;
  location: string;
  notes: string;
  cost: string;
}
type Editing = { mode: 'create'; day: number } | { mode: 'edit'; activity: ActivityDTO } | null;

function ActivityForm({
  trip,
  editing,
  onClose,
}: {
  trip: TripDTO;
  editing: NonNullable<Editing>;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const existing = editing.mode === 'edit' ? editing.activity : null;
  const [draft, setDraft] = useState<Draft>(() => ({
    day: String(existing?.day ?? (editing.mode === 'create' ? editing.day : 1)),
    title: existing?.title ?? '',
    category: existing?.category ?? 'SIGHTSEEING',
    startTime: existing?.startTime ?? '',
    endTime: existing?.endTime ?? '',
    location: existing?.location ?? '',
    notes: existing?.notes ?? '',
    cost: existing?.estimatedCostMinor == null ? '' : String(fromMinor(existing.estimatedCostMinor, existing.currency)),
  }));
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({});
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const save = useMutation({
    mutationFn: () => {
      const cost = draft.cost.trim() ? parseAmount(draft.cost) : null;
      const body = {
        day: Number(draft.day),
        title: draft.title.trim(),
        category: draft.category,
        startTime: draft.startTime || null,
        endTime: draft.endTime || null,
        location: draft.location.trim(),
        notes: draft.notes.trim(),
        estimatedCostMinor: cost == null ? null : toMinor(cost, trip.currency),
      };
      // `version` lets the server detect that someone else edited this activity in the meantime.
      return existing
        ? api.patch<ActivityDTO>(`/itinerary/${trip.id}/${existing.id}`, { ...body, version: existing.version })
        : api.post<ActivityDTO>(`/itinerary/${trip.id}`, body);
    },
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: qk.itinerary(trip.id) });
      void queryClient.invalidateQueries({ queryKey: ['trip-activity', trip.id] });
      onClose();
    },
    onError: (err) => {
      // On a conflict, pull the latest version so the person can see what changed before retrying.
      if (err instanceof ApiError && err.code === 'EDIT_CONFLICT')
        void queryClient.invalidateQueries({ queryKey: qk.itinerary(trip.id) });
    },
  });
  const conflict = save.error instanceof ApiError && save.error.code === 'EDIT_CONFLICT';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Partial<Record<keyof Draft, string>> = {};
    if (draft.title.trim().length < 2) next.title = 'Give the activity a title';
    if (draft.startTime && draft.endTime && draft.endTime < draft.startTime)
      next.endTime = 'End time cannot be before the start time';
    if (draft.cost.trim() && parseAmount(draft.cost) == null) next.cost = 'Enter the cost as a number, for example 500';
    setErrors(next);
    if (Object.keys(next).length === 0) save.mutate();
  };

  const dayOptions = Array.from({ length: trip.days }, (_, i) => ({
    value: String(i + 1),
    label: `Day ${i + 1} · ${formatDate(dayDate(trip.startDate, i + 1), { weekday: 'short', day: 'numeric', month: 'short' })}`,
  }));

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={existing ? 'Edit activity' : 'Add activity'}
      footer={
        conflict ? (
          <Button onClick={onClose}>Close and review the latest version</Button>
        ) : (
          <>
            <Button variant="outline" onClick={onClose} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" form="activity-form" loading={save.isPending}>
              {existing ? 'Save changes' : 'Add activity'}
            </Button>
          </>
        )
      }
    >
      <form id="activity-form" onSubmit={submit} noValidate className="space-y-4">
        <TextField
          label="Title"
          maxLength={120}
          placeholder="e.g. Sunrise hike to the viewpoint"
          value={draft.title}
          onChange={(e) => set('title', e.target.value)}
          error={errors.title}
        />
        <div className="stagger grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Day"
            value={draft.day}
            onChange={(e) => set('day', e.target.value)}
            options={dayOptions}
            hint={existing ? 'Choose another day to move this activity.' : undefined}
          />
          <SelectField
            label="Category"
            value={draft.category}
            onChange={(e) => set('category', e.target.value as ItineraryCategory)}
            options={optionsFrom(ITINERARY_CATEGORIES, ITINERARY_CATEGORY_LABELS)}
          />
          <TextField
            label="Start time"
            optional
            type="time"
            value={draft.startTime}
            onChange={(e) => set('startTime', e.target.value)}
          />
          <TextField
            label="End time"
            optional
            type="time"
            value={draft.endTime}
            onChange={(e) => set('endTime', e.target.value)}
            error={errors.endTime}
          />
        </div>
        <TextField
          label="Location"
          optional
          maxLength={160}
          placeholder="Area or landmark"
          value={draft.location}
          onChange={(e) => set('location', e.target.value)}
          hint="A general area is enough — avoid exact private addresses."
        />
        <TextField
          label={`Estimated cost per person (${trip.currency})`}
          optional
          inputMode="decimal"
          placeholder="e.g. 500"
          value={draft.cost}
          onChange={(e) => set('cost', e.target.value)}
          error={errors.cost}
          hint="Your own estimate for planning — not a confirmed price."
        />
        <TextAreaField
          label="Notes"
          optional
          rows={3}
          maxLength={1000}
          value={draft.notes}
          onChange={(e) => set('notes', e.target.value)}
        />
        <FormError message={save.isError ? errorMessage(save.error) : null} />
      </form>
    </Modal>
  );
}

function ActivityRow({
  activity,
  index,
  count,
  readOnly,
  busy,
  onMove,
  onEdit,
  onDelete,
}: {
  activity: ActivityDTO;
  index: number;
  count: number;
  readOnly: boolean;
  busy: boolean;
  onMove: (direction: -1 | 1) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const a = activity;
  const time = a.startTime ? `${a.startTime}${a.endTime ? ` – ${a.endTime}` : ''}` : null;
  return (
    <li className="flex gap-3 rounded-2xl border border-ink-900/8 bg-white p-4">
      {!readOnly && (
        <div className="flex shrink-0 flex-col">
          <IconButton
            label={`Move "${a.title}" up`}
            disabled={index === 0 || busy}
            onClick={() => onMove(-1)}
            className="size-8"
          >
            <ArrowUp className="size-4" aria-hidden />
          </IconButton>
          <IconButton
            label={`Move "${a.title}" down`}
            disabled={index === count - 1 || busy}
            onClick={() => onMove(1)}
            className="size-8"
          >
            <ArrowDown className="size-4" aria-hidden />
          </IconButton>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-ink-950">{a.title}</h3>
          <Badge tone={CATEGORY_TONE[a.category]}>{ITINERARY_CATEGORY_LABELS[a.category]}</Badge>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-600">
          {time && (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-4" aria-hidden />
              {time}
            </span>
          )}
          {a.location && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4" aria-hidden />
              {a.location}
            </span>
          )}
          {a.estimatedCostMinor != null && (
            <span className="font-medium text-ink-800">≈ {money(a.estimatedCostMinor, a.currency)}</span>
          )}
        </div>
        {a.notes && (
          <p className="mt-2 flex gap-1.5 text-sm leading-6 whitespace-pre-line text-ink-700">
            <StickyNote className="mt-1 size-4 shrink-0 text-ink-400" aria-hidden />
            {a.notes}
          </p>
        )}
        <p className="mt-2 text-xs text-ink-500">
          Added by {a.createdBy.name}
          {a.updatedBy && ` · edited by ${a.updatedBy.name} ${timeAgo(a.updatedAt)}`}
        </p>
      </div>
      {!readOnly && (
        <div className="flex shrink-0 flex-col sm:flex-row">
          <IconButton label={`Edit "${a.title}"`} onClick={onEdit}>
            <Pencil className="size-4" aria-hidden />
          </IconButton>
          <IconButton label={`Delete "${a.title}"`} tone="danger" onClick={onDelete}>
            <Trash2 className="size-4" aria-hidden />
          </IconButton>
        </div>
      )}
    </li>
  );
}

export default function ItineraryPage() {
  const { tripId = '' } = useParams();
  const toast = useToast();
  const queryClient = useQueryClient();
  const tripQuery = useQuery({ queryKey: qk.trip(tripId), queryFn: () => api.get<TripDTO>(`/trips/${tripId}`) });
  const trip = tripQuery.data;
  const isMember = trip?.myMembershipStatus === 'ACTIVE';
  const list = useQuery({
    queryKey: qk.itinerary(tripId),
    queryFn: () => api.get<ActivityDTO[]>(`/itinerary/${tripId}`),
    enabled: isMember,
  });
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<ActivityDTO | null>(null);
  useTitle(trip ? `Itinerary · ${trip.title}` : 'Itinerary');

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: qk.itinerary(tripId) });
    void queryClient.invalidateQueries({ queryKey: ['trip-activity', tripId] });
  };
  const reorder = useMutation({
    mutationFn: (input: { day: number; orderedIds: string[] }) =>
      api.put<ActivityDTO[]>(`/itinerary/${tripId}/reorder`, input),
    onSuccess: (res) => {
      queryClient.setQueryData(qk.itinerary(tripId), res.data);
      void queryClient.invalidateQueries({ queryKey: ['trip-activity', tripId] });
    },
    onError: (err) => {
      toast.error(err);
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/itinerary/${tripId}/${id}`),
    onSuccess: (res) => {
      toast.success(res.message);
      setDeleting(null);
      refresh();
    },
    onError: (err) => {
      toast.error(err);
      setDeleting(null);
      refresh();
    },
  });

  const byDay = useMemo(() => {
    const map = new Map<number, ActivityDTO[]>();
    for (const a of list.data ?? []) map.set(a.day, [...(map.get(a.day) ?? []), a]);
    return map;
  }, [list.data]);

  if (tripQuery.isLoading || (isMember && list.isLoading)) return <PageSkeleton />;
  if (tripQuery.isError || !trip)
    return <ErrorState error={tripQuery.error} onRetry={() => void tripQuery.refetch()} />;
  const back = { to: `/trips/${trip.id}`, label: trip.title };
  if (!isMember) {
    return (
      <div>
        <PageHeader back={back} title="Itinerary" />
        <EmptyState
          icon={Lock}
          title="Itineraries are private to trip members"
          description="Exact plans are never shown publicly. Join the trip to see and edit its itinerary."
          action={<ButtonLink to={back.to}>Back to trip</ButtonLink>}
        />
      </div>
    );
  }
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;

  const readOnly = trip.status === 'CANCELLED';
  const total = list.data?.length ?? 0;
  const move = (day: number, index: number, direction: -1 | 1) => {
    const ids = (byDay.get(day) ?? []).map((a) => a.id);
    const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorder.mutate({ day, orderedIds: ids });
  };
  // Activities saved for a day beyond the trip's current length (after the dates were shortened) are still shown.
  const dayCount = Math.max(trip.days, ...[...byDay.keys()]);

  return (
    <div>
      <PageHeader
        back={back}
        title="Itinerary"
        subtitle={`${trip.destination} · ${plural(trip.days, 'day')} · ${plural(total, 'activity', 'activities')}. Everyone on the trip can add and edit.`}
        actions={
          !readOnly && (
            <Button
              onClick={() => setEditing({ mode: 'create', day: 1 })}
              leftIcon={<Plus className="size-4" aria-hidden />}
            >
              Add activity
            </Button>
          )
        }
      />
      {readOnly && (
        <div className="mb-6">
          <Notice tone="warning" icon={Lock} title="Read-only">
            This trip was cancelled, so its itinerary can no longer be changed.
          </Notice>
        </div>
      )}

      <div className="stagger grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {total === 0 && !readOnly && (
            <EmptyState
              icon={CalendarPlus}
              title="Start planning your days"
              description="Add sights, meals, transport and rest stops. Reorder them as the plan takes shape."
              action={<Button onClick={() => setEditing({ mode: 'create', day: 1 })}>Add the first activity</Button>}
            />
          )}
          {Array.from({ length: dayCount }, (_, i) => i + 1).map((day) => {
            const items = byDay.get(day) ?? [];
            const costed = items.filter((a) => a.estimatedCostMinor != null);
            const subtotal = costed.reduce((sum, a) => sum + (a.estimatedCostMinor ?? 0), 0);
            const outside = day > trip.days;
            if (total === 0 && day > 1) return null;
            return (
              <section key={day} aria-labelledby={`day-${day}`}>
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 id={`day-${day}`} className="text-lg font-semibold">
                      Day {day}
                      {!outside && (
                        <span className="ml-2 text-sm font-normal text-ink-600">
                          {formatDate(dayDate(trip.startDate, day), { weekday: 'long', day: 'numeric', month: 'long' })}
                        </span>
                      )}
                    </h2>
                    {outside && (
                      <p className="text-sm text-amber-800">
                        This day is outside the trip’s current dates. Move or remove these activities.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {costed.length > 0 && (
                      <p className="text-sm text-ink-600">
                        Estimated: <span className="font-semibold text-ink-900">{money(subtotal, trip.currency)}</span>{' '}
                        pp
                      </p>
                    )}
                    {!readOnly && !outside && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditing({ mode: 'create', day })}
                        leftIcon={<Plus className="size-4" aria-hidden />}
                        aria-label={`Add activity to day ${day}`}
                      >
                        Add
                      </Button>
                    )}
                  </div>
                </div>
                {items.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-ink-200 px-4 py-5 text-sm text-ink-500">
                    Nothing planned for this day yet.
                  </p>
                ) : (
                  <ol className="space-y-3">
                    {items.map((a, index) => (
                      <ActivityRow
                        key={a.id}
                        activity={a}
                        index={index}
                        count={items.length}
                        readOnly={readOnly}
                        busy={reorder.isPending}
                        onMove={(direction) => move(day, index, direction)}
                        onEdit={() => setEditing({ mode: 'edit', activity: a })}
                        onDelete={() => setDeleting(a)}
                      />
                    ))}
                  </ol>
                )}
              </section>
            );
          })}
        </div>
        <aside className="space-y-6">
          <Card className="p-5 text-sm leading-6 text-ink-700 sm:p-6">
            <h2 className="mb-2 text-lg font-semibold">Good to know</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Costs are your own estimates, not confirmed prices.</li>
              <li>Check opening hours and availability with each venue — WanderMatch does not make bookings.</li>
              <li>If two people edit the same activity, the second save is paused so nothing is overwritten.</li>
            </ul>
          </Card>
          <ActivityHistory
            tripId={trip.id}
            area="ITINERARY"
            title="Itinerary history"
            emptyText="Changes to the itinerary will appear here."
          />
        </aside>
      </div>

      {editing && (
        <ActivityForm
          key={editing.mode === 'edit' ? `${editing.activity.id}-${editing.activity.version}` : `new-${editing.day}`}
          trip={trip}
          editing={editing}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        loading={remove.isPending}
        title={`Delete "${deleting?.title ?? ''}"?`}
        description="It is removed from the itinerary for everyone on the trip."
        confirmLabel="Delete activity"
        cancelLabel="Keep"
      />
    </div>
  );
}
