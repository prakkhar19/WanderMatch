import {
  inclusiveDays,
  type ActivityCreateInput,
  type ActivityDTO,
  type CurrencyCode,
  type ItineraryCategory,
} from '@wandermatch/shared';
import type { z } from 'zod';
import type { activityUpdateSchema } from '@wandermatch/shared';
import { ItineraryItem } from '../models';
import { AppError, badRequest, notFound } from '../utils/http';
import { assertWritable, logActivity, notifyMembers, requireMember } from './trip.service';
import { PUBLIC_USER_FIELDS, toPublicUser } from './user.service';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Lean = any;
const populate = [
  { path: 'createdBy', select: PUBLIC_USER_FIELDS },
  { path: 'updatedBy', select: PUBLIC_USER_FIELDS },
];

const toDTO = (a: Lean): ActivityDTO => ({
  id: String(a._id),
  tripId: String(a.trip),
  day: a.day,
  order: a.order,
  title: a.title,
  category: a.category as ItineraryCategory,
  startTime: a.startTime ?? null,
  endTime: a.endTime ?? null,
  location: a.location ?? '',
  notes: a.notes ?? '',
  estimatedCostMinor: a.estimatedCostMinor ?? null,
  currency: a.currency as CurrencyCode,
  createdBy: toPublicUser(a.createdBy, 'limited'),
  updatedBy: a.updatedBy ? toPublicUser(a.updatedBy, 'limited') : null,
  version: a.version ?? 0,
  createdAt: new Date(a.createdAt).toISOString(),
  updatedAt: new Date(a.updatedAt).toISOString(),
});

function assertDayInRange(trip: Lean, day: number) {
  const days = inclusiveDays(trip.startDate, trip.endDate);
  if (day > days)
    throw badRequest(
      `This trip has ${days} day${days === 1 ? '' : 's'} — day ${day} is outside it.`,
      'DAY_OUT_OF_RANGE',
    );
}

export async function listActivities(tripId: string, userId: string): Promise<ActivityDTO[]> {
  // Exact plans are for members only — never exposed on public trip pages or to unmatched strangers.
  await requireMember(tripId, userId);
  const rows = await ItineraryItem.find({ trip: tripId }).populate(populate).sort({ day: 1, order: 1, _id: 1 }).lean();
  return rows.map(toDTO);
}

export async function createActivity(tripId: string, userId: string, input: ActivityCreateInput): Promise<ActivityDTO> {
  const { trip } = await requireMember(tripId, userId);
  assertWritable(trip);
  assertDayInRange(trip, input.day);
  const last = await ItineraryItem.findOne({ trip: tripId, day: input.day }).sort({ order: -1 }).select('order').lean();
  const item = await ItineraryItem.create({
    ...input,
    trip: tripId,
    order: (last?.order ?? -1) + 1,
    currency: trip.currency,
    createdBy: userId,
  });
  await logActivity(tripId, userId, 'ITINERARY', 'added', `Added "${input.title}" to day ${input.day}`);
  await notifyMembers(
    tripId,
    userId,
    'ITINERARY_UPDATE',
    `Itinerary updated: ${trip.title}`,
    `"${input.title}" was added to day ${input.day}.`,
    `/trips/${tripId}/itinerary`,
  );
  return toDTO(await ItineraryItem.findById(item._id).populate(populate).lean());
}

type UpdateInput = z.infer<typeof activityUpdateSchema>;

/**
 * Optimistic concurrency: the update only applies if the stored version still
 * equals the one the client edited. Otherwise the caller gets 409 plus the
 * latest copy, so nobody silently overwrites a collaborator's change.
 */
export async function updateActivity(
  tripId: string,
  activityId: string,
  userId: string,
  input: UpdateInput,
): Promise<ActivityDTO> {
  const { trip } = await requireMember(tripId, userId);
  assertWritable(trip);
  const { version, ...changes } = input;
  const current = await ItineraryItem.findOne({ _id: activityId, trip: tripId }).lean();
  if (!current) throw notFound('Activity');
  const set: Record<string, unknown> = { updatedBy: userId };
  for (const [k, v] of Object.entries(changes)) if (v !== undefined) set[k] = v;
  const start = (set.startTime ?? current.startTime) as string | null;
  const end = (set.endTime ?? current.endTime) as string | null;
  if (start && end && end < start) throw badRequest('End time cannot be before the start time');
  if (changes.day !== undefined && changes.day !== current.day) {
    assertDayInRange(trip, changes.day);
    const last = await ItineraryItem.findOne({ trip: tripId, day: changes.day })
      .sort({ order: -1 })
      .select('order')
      .lean();
    set.order = (last?.order ?? -1) + 1;
  }
  const updated = await ItineraryItem.findOneAndUpdate(
    { _id: activityId, trip: tripId, version },
    { $set: set, $inc: { version: 1 } },
    { new: true },
  )
    .populate(populate)
    .lean();
  if (!updated) {
    throw new AppError(
      409,
      'EDIT_CONFLICT',
      'Someone else changed this activity while you were editing. Review the latest version and try again.',
    );
  }
  await logActivity(tripId, userId, 'ITINERARY', 'updated', `Updated "${updated.title}"`);
  return toDTO(updated);
}

export async function deleteActivity(tripId: string, activityId: string, userId: string): Promise<void> {
  const { trip } = await requireMember(tripId, userId);
  assertWritable(trip);
  const removed = await ItineraryItem.findOneAndDelete({ _id: activityId, trip: tripId }).lean();
  if (!removed) throw notFound('Activity');
  await logActivity(tripId, userId, 'ITINERARY', 'removed', `Removed "${removed.title}" from day ${removed.day}`);
}

/** Sets the order of one day. Ids must be exactly that day's activities (moving between days is an update). */
export async function reorderActivities(
  tripId: string,
  userId: string,
  day: number,
  orderedIds: string[],
): Promise<ActivityDTO[]> {
  const { trip } = await requireMember(tripId, userId);
  assertWritable(trip);
  const existing = await ItineraryItem.find({ trip: tripId, day }).select('_id').lean();
  const have = new Set(existing.map((e) => String(e._id)));
  if (
    new Set(orderedIds).size !== orderedIds.length ||
    orderedIds.length !== have.size ||
    !orderedIds.every((id) => have.has(id))
  ) {
    throw new AppError(409, 'EDIT_CONFLICT', 'The itinerary changed while you were reordering. Refresh and try again.');
  }
  await ItineraryItem.bulkWrite(
    orderedIds.map((id, index) => ({
      updateOne: { filter: { _id: id, trip: tripId, day }, update: { $set: { order: index } } },
    })),
  );
  await logActivity(tripId, userId, 'ITINERARY', 'reordered', `Reordered day ${day}`);
  return listActivities(tripId, userId);
}
