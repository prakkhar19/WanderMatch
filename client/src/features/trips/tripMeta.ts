import { addDays, parseISODate, toISODate, type TripStatus, type TripType } from '@wandermatch/shared';
import type { Tone } from '@/components/common';

export const STATUS_TONE: Record<TripStatus, Tone> = {
  DRAFT: 'neutral',
  OPEN: 'success',
  FULL: 'info',
  IN_PROGRESS: 'brand',
  COMPLETED: 'dark',
  CANCELLED: 'danger',
};

export const TYPE_TONE: Record<TripType, Tone> = { SOLO: 'neutral', GROUP: 'info', UNKNOWN_DUO: 'coral' };

/** ISO calendar date of day `n` (1-based) of a trip. */
export const dayDate = (startDate: string, n: number): string =>
  toISODate(addDays(parseISODate(startDate.slice(0, 10)), n - 1));

/** Parses a user-typed amount ("1,500.50") into a number, or null when it is not a valid non-negative amount. */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/,/g, '').trim();
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) && value >= 0 ? value : null;
}
