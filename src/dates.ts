/**
 * Calendar days as `YYYY-MM-DD` keys, for birthdays and holidays: whole days,
 * not instants, so a holiday is the same day whatever the hour and the
 * daylight saving. Arithmetic on keys goes through UTC, where every day has
 * 24 hours; "today" is the local day of the computer, as everywhere else.
 */
import { dayKey } from '@kiosko/sdk';

const DAY = 86_400_000;

/** The key's day at 00:00 UTC (only for arithmetic, never shown). */
const utc = (key: string) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));

const keyOfUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The local day `at` falls in. */
export const todayKey = (at: number): string => dayKey(at);

export const addDays = (key: string, n: number): string => keyOfUtc(utc(key) + n * DAY);

/** Whole days from `a` to `b` (negative when `b` is earlier). */
export const daysBetween = (a: string, b: string): number => Math.round((utc(b) - utc(a)) / DAY);

/** 0 = Sunday … 6 = Saturday, as `Workday.days`. */
export const weekdayOf = (key: string): number => new Date(utc(key)).getUTCDay();

/** Local midnight of the key's day (for the formatters, which take instants). */
export const localMidnight = (key: string): number => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))).getTime();

export const isKey = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && keyOfUtc(utc(s)) === s;

export const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
