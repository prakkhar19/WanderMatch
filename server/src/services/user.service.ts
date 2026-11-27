import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import {
  ageOn,
  type AccountStatus,
  type CurrencyCode,
  type Me,
  type ProfileUpdateInput,
  type PublicUser,
  type SettingsInput,
  type UserRole,
} from '@wandermatch/shared';
import { cloudinaryConfigured, env } from '../config/env';
import { Block, Match, TripMembership, User } from '../models';
import { randomToken } from '../utils/crypto';
import { AppError, badRequest, notFound } from '../utils/http';

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyUser = any;

export const pairKey = (a: string, b: string) => [String(a), String(b)].sort().join(':');
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export type ProfileLevel = 'full' | 'preview' | 'limited';

/**
 * The ONLY way user documents leave the server for other people to see.
 * Email, date of birth, password hash and settings are never included.
 *  - full:    someone entitled to the whole public profile
 *  - preview: Unknown Duo candidates / proposals before mutual acceptance (first name only)
 *  - limited: a name and avatar, nothing else
 */
export function toPublicUser(user: AnyUser, level: ProfileLevel = 'full'): PublicUser {
  if (!user || !user._id) return { id: '', name: 'Unknown traveller', avatarUrl: null, limited: true };
  const id = String(user._id);
  if (user.status === 'DELETED' || user.status === 'PENDING_DELETION') {
    return { id, name: 'Deleted traveller', avatarUrl: null, limited: true };
  }
  if (level === 'limited') return { id, name: firstName(user.name), avatarUrl: user.avatarUrl ?? null, limited: true };
  const p = user.profile ?? {};
  const privacy = user.privacy ?? {};
  return {
    id,
    name: level === 'preview' ? firstName(user.name) : user.name,
    avatarUrl: user.avatarUrl ?? null,
    bio: p.bio ?? '',
    ...(privacy.showCity !== false && p.city ? { city: p.city } : {}),
    ...(p.country ? { country: p.country } : {}),
    ...(privacy.showAge !== false && user.dateOfBirth ? { age: ageOn(new Date(user.dateOfBirth)) } : {}),
    languages: p.languages ?? [],
    interests: p.interests ?? [],
    travelStyle: p.travelStyle ?? null,
    emailVerified: Boolean(user.emailVerified),
    ...(level === 'full' && user.createdAt ? { memberSince: new Date(user.createdAt).toISOString() } : {}),
  };
}

/** Fields needed to build any PublicUser — use with .select()/.populate(). */
export const PUBLIC_USER_FIELDS = 'name avatarUrl profile privacy dateOfBirth emailVerified status createdAt';

export function profileCompletion(user: AnyUser): number {
  const p = user.profile ?? {};
  const checks = [
    Boolean(user.avatarUrl),
    Boolean(p.bio),
    Boolean(p.city),
    Boolean(p.country),
    (p.languages?.length ?? 0) > 0,
    (p.interests?.length ?? 0) >= 3,
    Boolean(p.travelStyle),
    p.budgetMaxMinor != null,
    Boolean(p.tripDuration),
    Boolean(p.accommodation),
    Boolean(user.emailVerified),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export function toMe(user: AnyUser): Me {
  const p = user.profile ?? {};
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    role: user.role as UserRole,
    status: user.status as AccountStatus,
    dateOfBirth: new Date(user.dateOfBirth).toISOString().slice(0, 10),
    avatarUrl: user.avatarUrl ?? null,
    onboardingCompleted: user.onboardingCompleted,
    profileCompletion: profileCompletion(user),
    profile: {
      bio: p.bio ?? '',
      city: p.city ?? '',
      country: p.country ?? '',
      languages: p.languages ?? [],
      interests: p.interests ?? [],
      preferredDestinations: p.preferredDestinations ?? [],
      travelStyle: p.travelStyle ?? null,
      budgetMinMinor: p.budgetMinMinor ?? null,
      budgetMaxMinor: p.budgetMaxMinor ?? null,
      tripDuration: p.tripDuration ?? null,
      accommodation: p.accommodation ?? null,
      foodPreference: p.foodPreference ?? null,
      adventureLevel: p.adventureLevel ?? null,
    },
    privacy: {
      profileVisibility: user.privacy?.profileVisibility ?? 'PUBLIC',
      showAge: user.privacy?.showAge ?? true,
      showCity: user.privacy?.showCity ?? true,
      discoverable: user.privacy?.discoverable ?? true,
    },
    notificationPrefs: {
      emailMatches: user.notificationPrefs?.emailMatches ?? true,
      emailMessages: user.notificationPrefs?.emailMessages ?? false,
      emailTripUpdates: user.notificationPrefs?.emailTripUpdates ?? true,
      inAppMessages: user.notificationPrefs?.inAppMessages ?? true,
      inAppTripUpdates: user.notificationPrefs?.inAppTripUpdates ?? true,
    },
    settings: {
      currency: (user.settings?.currency ?? 'INR') as CurrencyCode,
      timezone: user.settings?.timezone ?? 'Asia/Kolkata',
    },
    createdAt: new Date(user.createdAt).toISOString(),
  };
}

/* ------------------------------------------------------------ relationships */

export async function isBlockedEitherWay(a: string, b: string): Promise<boolean> {
  return Boolean(
    await Block.exists({
      $or: [
        { blocker: a, blocked: b },
        { blocker: b, blocked: a },
      ],
    }),
  );
}

/** Everyone the user has blocked or been blocked by. */
export async function blockedUserIds(userId: string): Promise<string[]> {
  const rows = await Block.find({ $or: [{ blocker: userId }, { blocked: userId }] })
    .select('blocker blocked')
    .lean();
  return [...new Set(rows.map((r) => (String(r.blocker) === String(userId) ? String(r.blocked) : String(r.blocker))))];
}

export async function hasMutualMatch(a: string, b: string): Promise<boolean> {
  return Boolean(
    await Match.exists({ userPairKey: pairKey(a, b), status: { $in: ['MUTUALLY_ACCEPTED', 'COMPLETED'] } }),
  );
}

async function sharesActiveTrip(a: string, b: string): Promise<boolean> {
  const mine = await TripMembership.find({ user: a, status: 'ACTIVE' }).select('trip').lean();
  if (!mine.length) return false;
  return Boolean(await TripMembership.exists({ user: b, status: 'ACTIVE', trip: { $in: mine.map((m) => m.trip) } }));
}

async function getProfileLevel(viewerId: string, target: AnyUser): Promise<ProfileLevel> {
  const targetId = String(target._id);
  if (viewerId === targetId) return 'full';
  const visibility = target.privacy?.profileVisibility ?? 'PUBLIC';
  if (visibility === 'PUBLIC') return 'full';
  if (await hasMutualMatch(viewerId, targetId)) return 'full';
  if (visibility === 'MEMBERS' && (await sharesActiveTrip(viewerId, targetId))) return 'full';
  return 'limited';
}

export async function getPublicProfile(
  viewerId: string,
  userId: string,
): Promise<PublicUser & { blockedByMe: boolean }> {
  const target = await User.findById(userId).select(PUBLIC_USER_FIELDS).lean();
  if (!target || target.status === 'DELETED' || target.status === 'PENDING_DELETION' || target.status === 'BANNED')
    throw notFound('Traveller');
  const [blockedByMe, blockedMe] = await Promise.all([
    Block.exists({ blocker: viewerId, blocked: userId }),
    Block.exists({ blocker: userId, blocked: viewerId }),
  ]);
  // Being blocked looks identical to the profile not existing.
  if (blockedMe) throw notFound('Traveller');
  const level = await getProfileLevel(viewerId, target);
  return { ...toPublicUser(target, level), blockedByMe: Boolean(blockedByMe) };
}

/* ------------------------------------------------------------------ profile */

export async function getMe(userId: string): Promise<Me> {
  const user = await User.findById(userId).lean();
  if (!user) throw notFound('Account');
  return toMe(user);
}

export async function updateProfile(userId: string, input: ProfileUpdateInput): Promise<Me> {
  const set: Record<string, unknown> = {};
  const { name, completeOnboarding, currency, ...profile } = input;
  if (name !== undefined) set.name = name;
  if (currency !== undefined) set['settings.currency'] = currency;
  for (const [key, value] of Object.entries(profile)) {
    if (value !== undefined) set[`profile.${key}`] = value;
  }
  if (completeOnboarding) set.onboardingCompleted = true;
  const user = await User.findByIdAndUpdate(userId, { $set: set }, { new: true, runValidators: true }).lean();
  if (!user) throw notFound('Account');
  const min = user.profile?.budgetMinMinor;
  const max = user.profile?.budgetMaxMinor;
  if (min != null && max != null && min > max) {
    await User.updateOne({ _id: userId }, { $set: { 'profile.budgetMaxMinor': min } });
    user.profile!.budgetMaxMinor = min;
  }
  return toMe(user);
}

export async function updateSettings(userId: string, input: SettingsInput): Promise<Me> {
  const set: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input.privacy ?? {}))
    if (value !== undefined) set[`privacy.${key}`] = value;
  for (const [key, value] of Object.entries(input.notificationPrefs ?? {}))
    if (value !== undefined) set[`notificationPrefs.${key}`] = value;
  if (input.currency) set['settings.currency'] = input.currency;
  if (input.timezone) set['settings.timezone'] = input.timezone;
  const user = await User.findByIdAndUpdate(userId, { $set: set }, { new: true, runValidators: true }).lean();
  if (!user) throw notFound('Account');
  return toMe(user);
}

/* ------------------------------------------------------------------- avatar */

const here = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_ROOT = path.resolve(here, '../../uploads');

/** Trust the file's bytes, not its name or declared MIME type. */
export function sniffImage(buf: Buffer): { ext: 'jpg' | 'png' | 'webp'; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { ext: 'png', mime: 'image/png' };
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP')
    return { ext: 'webp', mime: 'image/webp' };
  return null;
}

async function uploadToCloudinary(buf: Buffer, mime: string): Promise<string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const folder = 'wandermatch/avatars';
  const transformation = 'c_fill,g_face,h_400,w_400,q_auto,f_auto';
  const toSign = `folder=${folder}&timestamp=${timestamp}&transformation=${transformation}${env.CLOUDINARY_API_SECRET}`;
  const form = new FormData();
  form.set('file', new Blob([new Uint8Array(buf)], { type: mime }));
  form.set('api_key', env.CLOUDINARY_API_KEY!);
  form.set('timestamp', timestamp);
  form.set('folder', folder);
  form.set('transformation', transformation);
  form.set('signature', crypto.createHash('sha1').update(toSign).digest('hex'));
  const res = await fetch(`https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { secure_url?: string };
  if (!res.ok || !json.secure_url)
    throw new AppError(502, 'UPLOAD_FAILED', 'The image could not be stored. Please try again.');
  return json.secure_url;
}

/**
 * Stores a profile photo in Cloudinary when configured; otherwise on the local
 * disk (development only — ephemeral on most hosts). Image bytes never go into MongoDB.
 */
export async function setAvatar(userId: string, file: { buffer: Buffer } | undefined): Promise<Me> {
  if (!file) throw badRequest('Choose an image to upload', 'UPLOAD_MISSING');
  const kind = sniffImage(file.buffer);
  if (!kind) throw badRequest('Profile photos must be JPEG, PNG or WebP images', 'UPLOAD_INVALID');
  let url: string;
  if (cloudinaryConfigured) {
    url = await uploadToCloudinary(file.buffer, kind.mime);
  } else {
    const dir = path.join(UPLOAD_ROOT, 'avatars');
    await fs.mkdir(dir, { recursive: true });
    const name = `${randomToken(16)}.${kind.ext}`;
    await fs.writeFile(path.join(dir, name), file.buffer, { flag: 'wx' });
    url = `/uploads/avatars/${name}`;
  }
  const previous = await User.findByIdAndUpdate(userId, { $set: { avatarUrl: url } })
    .select('avatarUrl')
    .lean();
  await removeLocalAvatar(previous?.avatarUrl);
  return getMe(userId);
}

async function removeLocalAvatar(url: string | null | undefined) {
  if (!url?.startsWith('/uploads/avatars/')) return;
  const file = path.join(UPLOAD_ROOT, 'avatars', path.basename(url));
  await fs.unlink(file).catch(() => undefined);
}

export async function removeAvatar(userId: string): Promise<Me> {
  const previous = await User.findByIdAndUpdate(userId, { $set: { avatarUrl: null } })
    .select('avatarUrl')
    .lean();
  await removeLocalAvatar(previous?.avatarUrl);
  return getMe(userId);
}
