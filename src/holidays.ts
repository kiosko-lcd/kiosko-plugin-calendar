/**
 * Public holidays from Nager.Date (nagerholidays.com, no key): the country's
 * and the region's, and the bridges they make with the user's working week.
 *
 * Nager.Date's API v4 gives each holiday its date, its English name, whether
 * it is national or which regions (ISO 3166-2 subdivisions) keep it, and its
 * kinds (public, bank, school…). It has no local names (v3 had them, and
 * ends on 2027-01-31), so the user may give each holiday a name of their own.
 *
 * A bridge (a «puente») is a working day, or two, between a holiday and the
 * weekend, or between two holidays: taking it off makes a long stretch of
 * days off. Which days are working ones is the user's (Settings → Work
 * hours), not the country's, and the days off set there count as well.
 */
import type { Workday } from '@kiosko/sdk';
import { addDays, isKey, weekdayOf } from './dates.ts';

export const NAGER_HOST = 'nagerholidays.com';

export const holidaysUrl = (country: string, year: number): string => `https://${NAGER_HOST}/api/v4/Holidays/${country}/${year}`;

/** Nager.Date's kinds of holiday. Only `Public` ones are days off for everybody. */
export const HOLIDAY_TYPES = ['Public', 'Bank', 'School', 'Authorities', 'Optional', 'Observance'] as const;
export type HolidayType = (typeof HOLIDAY_TYPES)[number];

/** The countries Nager.Date has holidays for (its `Countries/Available`, 2026-12-07). */
export const COUNTRIES = (
  'AD AG AI AL AM AO AR AT AU AW AX BA BB BD BE BF BG BH BI BJ BL BM BO BQ BR BS BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GW GY ' +
  'HK HN HR HT HU ID IE IM IQ IS IT JE JM JP KE KH KI KM KN KR KY KZ LC LI LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MN MP MQ MR MS MT MW MX MZ NA NC NE NF NG NI NL NO NR NU NZ PA PE PF PG PH PL PM PN PR PT PW PY RO RS RU RW SB SC SD SE SG SH SI SJ SK SL SM SN ' +
  'SO SR SS ST SV SX SY SZ TC TD TG TK TN TO TR TT TV TZ UA UG US UY VA VC VE VG VI VN VU WF WS YE ZA ZM ZW'
).split(' ');

/** One holiday as Nager.Date gives it. */
export interface NagerHoliday {
  date: string;
  /** English. */
  name: string;
  /** Applies to the whole country. */
  national: boolean;
  /** ISO 3166-2 codes of the regions that keep it, when not national. */
  regions: string[];
  types: HolidayType[];
}

/**
 * Nager.Date's answer (v4; v3's fields are read too, should a copy on disk
 * be one), unknown kinds and broken entries left out. An empty body (the
 * country has no data: Nager.Date answers 204) is an empty list.
 */
export function parseNager(body: unknown): NagerHoliday[] {
  if (!Array.isArray(body)) return [];
  const out: NagerHoliday[] = [];
  for (const raw of body as Record<string, unknown>[]) {
    if (!raw || typeof raw !== 'object' || !isKey(raw.date)) continue;
    const name = String((raw.localName as string | undefined) ?? raw.name ?? '').trim();
    if (!name) continue;
    const regions = (Array.isArray(raw.subdivisionCodes) ? raw.subdivisionCodes : Array.isArray(raw.counties) ? raw.counties : []).filter((r): r is string => typeof r === 'string');
    const national = typeof raw.nationalHoliday === 'boolean' ? raw.nationalHoliday : typeof raw.global === 'boolean' ? raw.global : regions.length === 0;
    const types = (Array.isArray(raw.holidayTypes) ? raw.holidayTypes : Array.isArray(raw.types) ? raw.types : ['Public']).filter((t): t is HolidayType => (HOLIDAY_TYPES as readonly unknown[]).includes(t));
    out.push({ date: raw.date, name, national, regions, types: types.length ? types : ['Public'] });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** A day with one or more holidays, as the widgets show it. */
export interface Holiday {
  date: string;
  /** In the user's words when they renamed it, else Nager.Date's (English). Empty for a day off of the user's own. */
  names: string[];
  /** Kept only in the region (not national). */
  regional?: boolean;
  /** A day off from Settings → Work hours, not from Nager.Date. */
  own?: boolean;
}

/** Every region any holiday of the list names, sorted: the choices for the region option. */
export const regionsOf = (list: readonly NagerHoliday[]): string[] => [...new Set(list.flatMap((h) => h.regions))].sort();

/** Upper case, and `MD` alone completed with the country (`ES-MD`). */
export function regionCode(country: string, region: string): string {
  const r = region.trim().toUpperCase();
  if (!r) return '';
  return r.includes('-') ? r : `${country}-${r}`;
}

/**
 * The holidays that apply: national ones and those of `region`, of the
 * kinds asked for, one entry per day (two holidays on one day, as Holy
 * Saturday and Ching Ming in Hong Kong, share it), renamed as the user asks.
 */
export function holidaysFor(list: readonly NagerHoliday[], o: { region: string; types: readonly string[]; names?: Record<string, string> }): Holiday[] {
  const byDate = new Map<string, Holiday>();
  const types = o.types.length ? o.types : ['Public'];
  for (const h of list) {
    if (!h.types.some((t) => types.includes(t))) continue;
    if (!h.national && !(o.region && h.regions.includes(o.region))) continue;
    const name = o.names?.[h.name]?.trim() || h.name;
    const day = byDate.get(h.date);
    if (!day) byDate.set(h.date, { date: h.date, names: [name], ...(h.national ? {} : { regional: true }) });
    else {
      if (!day.names.includes(name)) day.names.push(name);
      if (h.national) delete day.regional;
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** The user's own days off (Settings → Work hours) merged in, as unnamed days; a day both are keeps the holiday. */
export function withOwnDaysOff(list: readonly Holiday[], own: readonly string[]): Holiday[] {
  const dates = new Set(list.map((h) => h.date));
  const extra = [...new Set(own)].filter((d) => isKey(d) && !dates.has(d)).map((date): Holiday => ({ date, names: [], own: true }));
  return [...list, ...extra].sort((a, b) => a.date.localeCompare(b.date));
}

/** Holidays from `from` on (that day included), at most `days` ahead. */
export function upcomingHolidays(list: readonly Holiday[], from: string, days: number): Holiday[] {
  const until = addDays(from, days);
  return list.filter((h) => h.date >= from && h.date <= until);
}

export interface Bridge {
  /** The working days to take off, in order. */
  take: string[];
  /** The stretch of days off it makes, first and last day. */
  from: string;
  to: string;
  /** Days off in a row. */
  length: number;
  /** The holidays in that stretch (one at least). */
  holidays: Holiday[];
}

/**
 * The bridges from `from` to `until`: each run of at most `maxDays` working
 * days with days off on both sides, where those days off include a holiday
 * (not only a weekend). In order; only those whose first day to take is
 * `from` or later.
 */
export function bridgesOf(list: readonly Holiday[], workday: Pick<Workday, 'days'>, from: string, until: string, maxDays = 1): Bridge[] {
  if (!workday.days.length) return [];
  const holiday = new Map(list.map((h) => [h.date, h]));
  const off = (d: string) => holiday.has(d) || !workday.days.includes(weekdayOf(d));
  const out: Bridge[] = [];
  let d = from;
  while (d <= until) {
    if (off(d)) {
      d = addDays(d, 1);
      continue;
    }
    // A run of working days starting at d.
    let end = d;
    while (!off(addDays(end, 1)) && end <= until) end = addDays(end, 1);
    const take: string[] = [];
    for (let x = d; x <= end; x = addDays(x, 1)) take.push(x);
    const before = addDays(d, -1);
    const after = addDays(end, 1);
    if (take.length <= maxDays && off(before) && off(after)) {
      let first = before;
      while (off(addDays(first, -1))) first = addDays(first, -1);
      let last = after;
      while (off(addDays(last, 1))) last = addDays(last, 1);
      const within: Holiday[] = [];
      for (let x = first; x <= last; x = addDays(x, 1)) {
        const h = holiday.get(x);
        if (h) within.push(h);
      }
      if (within.length) {
        let length = 0;
        for (let x = first; x <= last; x = addDays(x, 1)) length++;
        out.push({ take, from: first, to: last, length, holidays: within });
      }
    }
    d = addDays(end, 1);
  }
  return out;
}

/** The region of a BCP 47 locale (`es-ES` → `ES`), if it names one. */
export function countryOfLocale(locale: string): string {
  try {
    return new Intl.Locale(locale).region ?? '';
  } catch {
    return '';
  }
}
