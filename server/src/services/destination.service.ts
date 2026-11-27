import type { CurrencyCode, DestinationDTO, Interest } from '@wandermatch/shared';
import { normalizePlace } from '@wandermatch/shared';
import { logger } from '../config/logger';
import { DESTINATION_SEEDS } from '../data/destinations';
import { Destination, SavedItem, User } from '../models';
import { notFound, pageMeta } from '../utils/http';

/* eslint-disable @typescript-eslint/no-explicit-any */
export const toDestinationDTO = (d: any, saved?: boolean): DestinationDTO => ({
  id: String(d._id),
  slug: d.slug,
  name: d.name,
  country: d.country,
  region: d.region,
  tagline: d.tagline,
  description: d.description,
  imageUrl: d.imageUrl,
  imageAlt: d.imageAlt,
  imageCredit: d.imageCredit,
  interests: d.interests as Interest[],
  bestSeasons: d.bestSeasons,
  attractions: d.attractions,
  activities: d.activities,
  safetyTips: d.safetyTips,
  estimatedDailyBudget: {
    budget: d.estimatedDailyBudget?.budget ?? 0,
    mid: d.estimatedDailyBudget?.mid ?? 0,
    premium: d.estimatedDailyBudget?.premium ?? 0,
  },
  budgetCurrency: d.budgetCurrency as CurrencyCode,
  popular: d.popular,
  ...(saved !== undefined ? { saved } : {}),
});

/** Curated reference data is upserted on startup so every environment has destinations to explore. */
export async function ensureDestinations(): Promise<void> {
  const result = await Destination.bulkWrite(
    DESTINATION_SEEDS.map((d) => ({ updateOne: { filter: { slug: d.slug }, update: { $set: d }, upsert: true } })),
    { ordered: false },
  );
  if (result.upsertedCount) logger.info({ added: result.upsertedCount }, 'Destination reference data loaded');
}

async function savedIds(userId: string | null): Promise<Set<string>> {
  if (!userId) return new Set();
  const rows = await SavedItem.find({ user: userId, kind: 'DESTINATION' }).select('itemId').lean();
  return new Set(rows.map((r) => String(r.itemId)));
}

export async function listDestinations(
  viewerId: string | null,
  q: { page: number; limit: number; q?: string; country?: string; interests?: string[]; popular?: 'true' | 'false' },
) {
  const filter: Record<string, unknown> = {};
  if (q.q) {
    const key = normalizePlace(q.q);
    if (key) filter.searchText = new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  }
  if (q.country) filter.country = q.country;
  if (q.interests?.length) filter.interests = { $in: q.interests };
  if (q.popular) filter.popular = q.popular === 'true';
  const [rows, total, saved] = await Promise.all([
    Destination.find(filter)
      .sort({ popular: -1, name: 1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Destination.countDocuments(filter),
    savedIds(viewerId),
  ]);
  return {
    items: rows.map((d) => toDestinationDTO(d, viewerId ? saved.has(String(d._id)) : undefined)),
    meta: pageMeta(q.page, q.limit, total),
  };
}

export async function getDestination(idOrSlug: string, viewerId: string | null): Promise<DestinationDTO> {
  const doc = /^[a-f0-9]{24}$/i.test(idOrSlug)
    ? await Destination.findById(idOrSlug).lean()
    : await Destination.findOne({ slug: idOrSlug.toLowerCase() }).lean();
  if (!doc) throw notFound('Destination');
  const saved = viewerId
    ? Boolean(await SavedItem.exists({ user: viewerId, kind: 'DESTINATION', itemId: doc._id }))
    : undefined;
  return toDestinationDTO(doc, saved);
}

export async function listCountries(): Promise<string[]> {
  return (await Destination.distinct('country')).sort();
}

export async function listSavedDestinations(userId: string): Promise<DestinationDTO[]> {
  const saved = await SavedItem.find({ user: userId, kind: 'DESTINATION' }).sort({ createdAt: -1 }).lean();
  const docs = await Destination.find({ _id: { $in: saved.map((s) => s.itemId) } }).lean();
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  return saved
    .map((s) => byId.get(String(s.itemId)))
    .filter(Boolean)
    .map((d) => toDestinationDTO(d, true));
}

/** Simple, explainable recommendation: destinations ranked by overlap with the traveller's interests. */
export async function recommendDestinations(userId: string, limit = 6): Promise<DestinationDTO[]> {
  const user = await User.findById(userId).select('profile.interests').lean();
  const interests = user?.profile?.interests ?? [];
  const [docs, saved] = await Promise.all([
    Destination.find(interests.length ? { interests: { $in: interests } } : { popular: true }).lean(),
    savedIds(userId),
  ]);
  const scored = docs
    .map((d) => ({ d, score: d.interests.filter((i) => interests.includes(i)).length + (d.popular ? 0.5 : 0) }))
    .sort((a, b) => b.score - a.score || a.d.name.localeCompare(b.d.name))
    .slice(0, limit);
  return scored.map(({ d }) => toDestinationDTO(d, saved.has(String(d._id))));
}
