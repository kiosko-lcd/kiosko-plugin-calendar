/**
 * Samples for the gallery and the editor, derived from `now` only: a
 * birthday today and a few in the next weeks (generic names in the
 * language of the screen), and holidays ahead with made-up names tied to
 * no date, one on a Thursday so the Friday makes a bridge.
 */
import { localize, type Localized } from '@kiosko/sdk';
import type { Birthday } from './birthdays.ts';
import { addDays, todayKey, weekdayOf } from './dates.ts';
import { L } from './days-words.ts';
import type { Holiday } from './holidays.ts';

export interface HolidaysData {
  country: string;
  region: string;
  /** National and regional ones of the kinds asked for, this year and the next, one per day. */
  holidays: Holiday[];
  /** Every region the country's holidays name (choices for the region option). */
  regions: string[];
  /** Nager.Date's names, in English (choices for renaming them). */
  names: string[];
  fetched: number;
}

const NAMES: Record<string, [string, string?][]> = {
  en: [['Alex Morgan', 'Alex'], ['Sam Taylor', 'Sam'], ['Jordan Lee', 'Jordan'], ['Robin Clarke', 'Robin'], ['Kim Park', 'Kim']],
  es: [['Ana García', 'Ana'], ['Luis Pérez', 'Luis'], ['Marta Ruiz', 'Marta'], ['Pablo Gómez', 'Pablo'], ['Lucía Martín', 'Lucía']],
  de: [['Lena Schmidt', 'Lena'], ['Jonas Weber', 'Jonas'], ['Mia Fischer', 'Mia'], ['Paul Wagner', 'Paul'], ['Emma Becker', 'Emma']],
  'zh-Hans': [['王芳', '芳'], ['李伟', '伟'], ['张敏', '敏'], ['刘洋', '洋'], ['陈静', '静']],
  'zh-Hant': [['王芳', '芳'], ['李偉', '偉'], ['張敏', '敏'], ['劉洋', '洋'], ['陳靜', '靜']],
};

const langOf = (locale: string) => (/^zh-(Hant|TW|HK|MO)/i.test(locale) ? 'zh-Hant' : /^zh/i.test(locale) ? 'zh-Hans' : (locale.slice(0, 2) as string));

export function demoBirthdays(now: number, locale = 'en'): Birthday[] {
  const names = NAMES[langOf(locale)] ?? NAMES.en!;
  const today = todayKey(now);
  const year = Number(today.slice(0, 4));
  // In days from today, and the age turned (none: the year is not known).
  const plan: [number, number | undefined][] = [[0, 40], [3, 7], [9, undefined], [16, 33], [27, 65]];
  return plan.map(([days, age], i) => {
    const key = addDays(today, days);
    const [name, given] = names[i]!;
    const y = Number(key.slice(0, 4));
    return { name, ...(given ? { given } : {}), month: Number(key.slice(5, 7)), day: Number(key.slice(8, 10)), ...(age !== undefined ? { year: (y || year) - age } : {}) };
  });
}

const HOLIDAY_NAMES: Localized[] = [
  L('Constitution Day', 'Día de la Constitución', 'Verfassungstag', '宪法日', '憲法日'),
  L('Harvest Festival', 'Fiesta de la Cosecha', 'Erntedankfest', '丰收节', '豐收節'),
  L('Founders’ Day', 'Día de los Fundadores', 'Gründungstag', '建城纪念日', '建城紀念日'),
  L('Flower Festival', 'Fiesta de las Flores', 'Blumenfest', '花节', '花節'),
];

export function demoHolidays(now: number, locale = 'en'): HolidaysData {
  const today = todayKey(now);
  // The first Thursday at least four days ahead: its Friday is a bridge.
  let thursday = addDays(today, 4);
  while (weekdayOf(thursday) !== 4) thursday = addDays(thursday, 1);
  const dates = [thursday, addDays(thursday, 19), addDays(thursday, 33), addDays(thursday, 61)];
  const holidays: Holiday[] = dates.map((date, i) => ({ date, names: [localize(HOLIDAY_NAMES[i]!, locale)], ...(i === 1 ? { regional: true } : {}) }));
  return { country: 'ES', region: 'ES-MD', holidays, regions: ['ES-MD'], names: HOLIDAY_NAMES.map((n) => localize(n, 'en')), fetched: now };
}
