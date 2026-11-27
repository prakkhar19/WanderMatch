import { DEFAULT_LOCALE, DEFAULT_TIMEZONE, formatMoney, type CurrencyCode } from '@wandermatch/shared';

/**
 * Trip dates are calendar dates stored as UTC midnight, so they are always
 * rendered in UTC (they must read the same for every viewer). Timestamps such
 * as "sent at" are rendered in the viewer's chosen timezone.
 */
export function formatDate(
  iso: string,
  opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00.000Z` : iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(DEFAULT_LOCALE, { ...opts, timeZone: 'UTC' }).format(date);
}

export function formatDateRange(start: string, end: string): string {
  const s = new Date(`${start.slice(0, 10)}T00:00:00.000Z`);
  const e = new Date(`${end.slice(0, 10)}T00:00:00.000Z`);
  const sameYear = s.getUTCFullYear() === e.getUTCFullYear();
  const sameMonth = sameYear && s.getUTCMonth() === e.getUTCMonth();
  if (start.slice(0, 10) === end.slice(0, 10)) return formatDate(start);
  const startText = formatDate(start, {
    day: 'numeric',
    ...(sameMonth ? {} : { month: 'short' }),
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  return `${startText} – ${formatDate(end)}`;
}

export function formatDateTime(iso: string, timeZone: string = DEFAULT_TIMEZONE): string {
  try {
    return new Intl.DateTimeFormat(DEFAULT_LOCALE, {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function formatTime(iso: string, timeZone: string = DEFAULT_TIMEZONE): string {
  try {
    return new Intl.DateTimeFormat(DEFAULT_LOCALE, { hour: 'numeric', minute: '2-digit', timeZone }).format(
      new Date(iso),
    );
  } catch {
    return '';
  }
}

export function timeAgo(iso: string): string {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, 'minute'],
    [3600, 'hour'],
    [86400, 'day'],
    [604800, 'week'],
    [2629800, 'month'],
    [31557600, 'year'],
  ];
  let unit: Intl.RelativeTimeFormatUnit = 'minute';
  let size = 60;
  for (const [s, u] of units) {
    if (seconds >= s) {
      unit = u;
      size = s;
    }
  }
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(-Math.round(seconds / size), unit);
}

/** Time left until `iso`, e.g. "2 days", "5 hours"; null once it has passed. */
export function timeLeft(iso: string): string | null {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return null;
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 48) return `${Math.floor(hours / 24)} days`;
  if (hours >= 1) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

export const money = (minor: number | null | undefined, currency: CurrencyCode): string =>
  minor == null ? '—' : formatMoney(minor, currency);

export const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || '?';

export const todayISO = (): string => new Date().toISOString().slice(0, 10);
export const cn = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ');
export const plural = (n: number, word: string, pluralWord = `${word}s`): string =>
  `${n} ${n === 1 ? word : pluralWord}`;
