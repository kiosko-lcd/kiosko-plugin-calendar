// The birthdays and holidays cards: what they say with real data (Nextcloud's
// contacts, Nager.Date's Spain) and with their samples, that they stay in
// their box at every size (a Kindle page and thin bars included), and that
// they keep quiet when there is nothing coming.
process.env.TZ = 'Europe/Madrid';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_WORKDAY, defaultsOf, type Theme } from '@kiosko/sdk';
import { renderWidget, widgetState } from '@kiosko/sdk/testing';
import { mergeBirthdays, parseVcards, type Birthday } from './birthdays.ts';
import { demoBirthdays, demoHolidays, type HolidaysData } from './days-demo.ts';
import { BIRTHDAYS, HOLIDAYS } from './days-source.ts';
import { birthdaysWidget, holidaysWidget } from './days-widgets.ts';
import { holidaysFor, parseNager, regionsOf } from './holidays.ts';
import { PANEL_FONTS, panelTheme } from './test-helpers.ts';

const fx = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
// Tuesday 8 December 2026, 10:00 in Madrid: a holiday, and Luis's birthday.
const now = Date.parse('2026-12-08T10:00:00+01:00');
const contacts: Birthday[] = mergeBirthdays([parseVcards(fx('nextcloud-contacts.vcf'))]);
const nager = [...parseNager(JSON.parse(fx('nager-ES-2026.json'))), ...parseNager(JSON.parse(fx('nager-ES-2027.json')))];
const spain = (region: string): HolidaysData => ({ country: 'ES', region, holidays: holidaysFor(nager, { region, types: ['Public'] }), regions: regionsOf(nager), names: [], fetched: now });
const bOn = (list: Birthday[]) => ({ [BIRTHDAYS]: list });
const hOn = (data: HolidaysData) => ({ [HOLIDAYS]: data });

const sizes = [
  { w: 120, h: 70 },
  { w: 160, h: 90 },
  { w: 320, h: 240 },
  { w: 200, h: 400 },
  { w: 480, h: 300 },
  { w: 1920, h: 462 },
  { w: 1920, h: 120 },
  { w: 600, h: 800 },
];

/** Where the cards paint outside their box, with the system's fonts or with the given theme's. */
function spills(themeOf: (id: string) => string | Theme = (id) => id): string[] {
  const themes = ['midnight', 'paper', 'ink'];
  const locales = ['en', 'es', 'de', 'zh-Hans', 'zh-Hant'];
  const spills: string[] = [];
  let i = 0;
  const cases: [string, typeof birthdaysWidget | typeof holidaysWidget, Record<string, unknown>, number][] = [
    ['birthdays real', birthdaysWidget, bOn(contacts), now],
    ['birthdays sample', birthdaysWidget, bOn(demoBirthdays(now, 'de')), now],
    ['holidays Catalonia', holidaysWidget, hOn(spain('ES-CT')), Date.parse('2026-12-01T09:00:00+01:00')],
    ['holidays Madrid', holidaysWidget, hOn(spain('ES-MD')), now],
    ['holidays sample', holidaysWidget, hOn(demoHolidays(now, 'zh-Hant')), now],
  ];
  for (const [name, w, sources, at] of cases)
    for (const size of sizes) {
      const theme = themes[i % themes.length]!;
      const locale = locales[i++ % locales.length]!;
      const r = renderWidget(w as typeof birthdaysWidget, { now: at, size, theme: themeOf(theme), locale, sources });
      if (r.error || r.outside > 0) spills.push(`${name} ${size.w}×${size.h} ${theme} ${locale}: ${r.error ?? `${r.outside} px out`}`);
    }
  return spills;
}

test('both cards stay in their box, at every size, theme and language', () => {
  assert.deepEqual(spills(), []);
});

// Text is kept in by its ink, not its advance: some letters paint before their start (a "j") or past their width.
test('and with the panel’s own fonts, the same on every system', { skip: PANEL_FONTS ? false : 'DejaVu not found' }, () => {
  assert.deepEqual(spills(panelTheme), []);
});

test('birthdays: today’s big, with the age; the next ones by day, with theirs', () => {
  const r = renderWidget(birthdaysWidget, { now, size: { w: 340, h: 240 }, sources: bOn(contacts), options: { days: 60 } }); // room for «turns 40» with the panel's own fonts
  assert.deepEqual(r.texts.slice(0, 4), ['Today · Tuesday, December 8', 'Luis Pérez', 'turns 36 today', 'Happy birthday!']);
  // Each row: when (the dates in one form: short, as one long one doesn’t fit), the age on the right, then the name.
  assert.deepEqual(r.texts.slice(4), ['Saturday', 'turns 40', 'Ana García', 'Dec 24', 'Lena Schmidt', 'Jan 15', 'turns 48', '王芳']);
  // Without ages and with first names only (a screen others see), in Spanish, the day after.
  const es = renderWidget(birthdaysWidget, { now: now + 86_400_000, size: { w: 320, h: 240 }, locale: 'es', sources: bOn(contacts), options: { showAge: false, showSurnames: false } });
  assert.deepEqual(es.texts, ['Dentro de 3 días · sáb, 12 dic', 'Ana', 'jue, 24 dic', 'Lena']);
  // Where «cumple 40» would take too much of the row, the age alone; a long kicker a little smaller, whole.
  const tall = renderWidget(birthdaysWidget, { now, size: { w: 380, h: 440 }, locale: 'es', sources: bOn(contacts), options: { days: 60 } });
  assert.deepEqual(tall.texts.slice(0, 7), ['Hoy · martes, 8 de diciembre', 'Luis Pérez', 'cumple 36 hoy', '¡Feliz cumpleaños!', 'Sábado', '40', 'Ana García']);
  // In Chinese, the age as it is said there.
  const zh = renderWidget(birthdaysWidget, { now, size: { w: 320, h: 240 }, locale: 'zh-Hans', sources: bOn(contacts) });
  assert.deepEqual(zh.texts.slice(0, 6), ['今天 · 12月8日星期二', 'Luis Pérez', '今天满 36 岁', '生日快乐！', '星期六', '满 40 岁']);
  // Nothing yet: what to do.
  assert.deepEqual(renderWidget(birthdaysWidget, { now, sources: {}, demo: false }).texts.join(' '), 'No birthdays yet Add contacts (vCard), a birthday calendar or names and dates to the Birthdays source');
});

test('birthdays: out of the rotation with none coming; the panel may sleep unless one is today', () => {
  const state = (s: 'empty' | 'idle', list: Birthday[], at: number, options = {}) => widgetState(birthdaysWidget, s, { now: at, sources: bOn(list), options });
  assert.equal(state('empty', contacts, now), false);
  assert.equal(state('idle', contacts, now), false);
  // The day after: Ana in 3 days, nobody today.
  assert.equal(state('idle', contacts, now + 86_400_000), true);
  // Nothing in the next 30 days of February.
  assert.equal(state('empty', contacts, Date.parse('2027-03-01T10:00:00+01:00')), true);
  assert.equal(state('empty', contacts, Date.parse('2027-03-01T10:00:00+01:00'), { days: 366 }), false);
  assert.equal(birthdaysWidget.hideWhenEmpty, true);
});

test('holidays: the next one big, the bridge to take, the ones after', () => {
  // Catalonia on Tuesday 1 December: Sunday 6th is a holiday, Monday 7th the bridge to Tuesday 8th.
  const ct = renderWidget(holidaysWidget, { now: Date.parse('2026-12-01T09:00:00+01:00'), size: { w: 480, h: 300 }, sources: hOn(spain('ES-CT')) });
  assert.deepEqual(ct.texts.slice(0, 4), ['In 5 days', 'Constitution Day', 'Sunday, December 6', 'Bridge: take Mon, Dec 7 off, 4 days in a row']);
  assert.deepEqual(ct.texts.slice(4, 10), ['Tue, Dec 8', 'Immaculate Conception', 'Fri, Dec 25', 'Christmas Day', 'Sat, Dec 26', "St. Stephen's Day"]);
  // Madrid on the 8th: today is a holiday; no bridge left this year.
  const md = renderWidget(holidaysWidget, { now, size: { w: 520, h: 300 }, locale: 'es', sources: hOn(spain('ES-MD')) }); // the name on one line with the panel's fonts
  assert.deepEqual(md.texts.slice(0, 3), ['Hoy', 'Immaculate Conception', 'martes, 8 de diciembre']);
  assert.ok(!md.texts.some((t) => /Puente/.test(t)));
  assert.deepEqual(renderWidget(holidaysWidget, { now, sources: {}, demo: false }).texts, ['Choose your country', 'In the Holidays source']);
});

test('holidays: out of the rotation with none in the days it looks ahead; awake on the eve', () => {
  const state = (s: 'empty' | 'idle', at: number, options = {}) => widgetState(holidaysWidget, s, { now: at, sources: hOn(spain('ES-MD')), options });
  assert.equal(state('empty', now), false);
  assert.equal(state('empty', now + 86_400_000, { days: 7 }), true);
  assert.equal(state('idle', now), false);
  assert.equal(state('idle', Date.parse('2026-12-24T10:00:00+01:00')), false);
  assert.equal(state('idle', Date.parse('2026-12-15T10:00:00+01:00')), true);
  // The user's own days off (Settings → Work hours) count: the eve of one, awake.
  const ctx = (at: number, holidays: string[]) => ({ now: at, sources: hOn(spain('ES-MD')), options: defaultsOf(holidaysWidget.options!), data: undefined, working: true, workday: { ...DEFAULT_WORKDAY, holidays } });
  const eve = Date.parse('2026-12-17T10:00:00+01:00');
  assert.equal(holidaysWidget.idle!(ctx(eve, [])), true);
  assert.equal(holidaysWidget.idle!(ctx(eve, ['2026-12-18'])), false);
  // And a bridge: Thursday 24 off makes Wednesday 23 one; awake the day before taking it.
  assert.equal(holidaysWidget.idle!(ctx(Date.parse('2026-12-22T10:00:00+01:00'), ['2026-12-24'])), true);
  assert.equal(holidaysWidget.idle!(ctx(Date.parse('2026-12-22T10:00:00+01:00'), ['2026-12-23'])), false);
});
