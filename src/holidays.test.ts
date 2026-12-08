// Holidays out of Nager.Date's real answers (recorded on 2026-12-07): the
// national and regional ones, the bridges they make with a working week
// (checked against Nager.Date's own long weekends for Spain), the user's
// days off, renames and the kinds of holiday.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_WORKDAY } from '@kiosko/sdk';
import { addDays, daysBetween, weekdayOf } from './dates.ts';
import { bridgesOf, COUNTRIES, countryOfLocale, holidaysFor, holidaysUrl, parseNager, regionCode, regionsOf, upcomingHolidays, withOwnDaysOff } from './holidays.ts';

const fx = (name: string) => JSON.parse(readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')) as unknown;
const es = [...parseNager(fx('nager-ES-2026.json')), ...parseNager(fx('nager-ES-2027.json'))];
const publicOnly = { region: '', types: ['Public'] };

test('parse: Nager.Date v4 as it answers, every country it lists', () => {
  const es26 = parseNager(fx('nager-ES-2026.json'));
  assert.equal(es26.length, 35);
  assert.deepEqual(es26[0], { date: '2026-01-01', name: "New Year's Day", national: true, regions: [], types: ['Public'] });
  const madrid = es26.find((h) => h.date === '2026-05-02')!;
  assert.equal(madrid.national, false);
  assert.deepEqual(madrid.regions, ['ES-MD']);
  // v3's fields (a copy kept on disk by an older version) read the same, with the local name.
  assert.deepEqual(parseNager([{ date: '2026-12-08', localName: 'Inmaculada Concepción', name: 'Immaculate Conception', global: true, counties: null, types: ['Public'] }])[0], { date: '2026-12-08', name: 'Inmaculada Concepción', national: true, regions: [], types: ['Public'] });
  // Broken entries and an empty answer (204: no data for the country) are nothing.
  assert.deepEqual(parseNager([{ date: '2026-02-30', name: 'x' }, { name: 'no date' }, null]), []);
  assert.deepEqual(parseNager(''), []);
  const countries = (fx('nager-countries.json') as { countryCode: string }[]).map((c) => c.countryCode);
  assert.deepEqual(COUNTRIES, countries);
  assert.equal(holidaysUrl('ES', 2026), 'https://nagerholidays.com/api/v4/Holidays/ES/2026');
});

test('national ones, and a region’s on top: Madrid keeps 7 December, Catalonia 26 December', () => {
  const national = holidaysFor(es, publicOnly).filter((h) => h.date.startsWith('2026-12'));
  assert.deepEqual(national.map((h) => h.date), ['2026-12-06', '2026-12-08', '2026-12-25']);
  const md = holidaysFor(es, { region: 'ES-MD', types: ['Public'] }).filter((h) => h.date.startsWith('2026-12'));
  assert.deepEqual(md.map((h) => h.date), ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-25']);
  assert.equal(md[1]!.regional, true);
  assert.equal(md[0]!.regional, undefined);
  const ct = holidaysFor(es, { region: 'ES-CT', types: ['Public'] }).filter((h) => h.date.startsWith('2026-12'));
  assert.deepEqual(ct.map((h) => h.date), ['2026-12-06', '2026-12-08', '2026-12-25', '2026-12-26']);
  assert.deepEqual(regionsOf(es).slice(0, 4), ['ES-AN', 'ES-AR', 'ES-AS', 'ES-CB']);
  assert.equal(regionsOf(es).length, 17);
  assert.equal(regionCode('ES', 'md'), 'ES-MD');
  assert.equal(regionCode('DE', 'de-by'), 'DE-BY');
  assert.equal(regionCode('ES', ' '), '');
});

test('two holidays on one day share it; a rename shows in the user’s words', () => {
  const hk = holidaysFor(parseNager(fx('nager-HK-2026.json')), publicOnly);
  const easter = hk.find((h) => h.date === '2026-04-04')!;
  assert.deepEqual(easter.names, ['Holy Saturday', 'Ching Ming Festival']);
  assert.equal(hk.length, 16);
  const renamed = holidaysFor(es, { region: 'ES-MD', types: ['Public'], names: { 'Immaculate Conception': 'Inmaculada Concepción', 'Constitution Day': ' ' } });
  assert.deepEqual(renamed.find((h) => h.date === '2026-12-08')!.names, ['Inmaculada Concepción']);
  // A blank rename keeps Nager.Date's name.
  assert.deepEqual(renamed.find((h) => h.date === '2026-12-06')!.names, ['Constitution Day']);
});

test('kinds: public by default; the rest of the United States’ only when asked', () => {
  const us = parseNager(fx('nager-US-2026.json'));
  const pub = holidaysFor(us, publicOnly);
  const all = holidaysFor(us, { region: '', types: ['Public', 'Bank', 'School', 'Authorities', 'Optional', 'Observance'] });
  assert.ok(pub.length < all.length, `${pub.length} < ${all.length}`);
  assert.ok(pub.some((h) => h.names.includes('Independence Day')));
  // Germany: only public ones, nine national and the rest by state.
  const de = parseNager(fx('nager-DE-2026.json'));
  assert.equal(holidaysFor(de, publicOnly).length, 9);
  assert.ok(holidaysFor(de, { region: 'DE-BY', types: ['Public'] }).some((h) => h.names.includes("All Saints' Day")));
  // China: Nager.Date gives the main day of each holiday, not the whole week off nor the working weekends.
  assert.equal(holidaysFor(parseNager(fx('nager-CN-2026.json')), publicOnly).length, 6);
});

test('bridges: Spain’s national ones match Nager.Date’s own long weekends that need a bridge day', () => {
  const list = holidaysFor(parseNager(fx('nager-ES-2026.json')), publicOnly);
  const ours = bridgesOf(list, DEFAULT_WORKDAY, '2026-01-01', '2026-12-31');
  const theirs = (fx('nager-v3-longweekend-ES-2026.json') as { startDate: string; endDate: string; dayCount: number; needBridgeDay: boolean; bridgeDays: string[] }[]).filter((w) => w.needBridgeDay);
  assert.deepEqual(
    ours.map((b) => ({ take: b.take, from: b.from, to: b.to, length: b.length })),
    theirs.map((w) => ({ take: w.bridgeDays, from: w.startDate, to: w.endDate, length: w.dayCount })),
  );
  assert.deepEqual(ours.map((b) => b.take[0]), ['2026-01-02', '2026-01-05', '2026-12-07']);
});

test('bridges follow the region, the working week and the user’s days off', () => {
  // In Madrid 7 December is a holiday already: five days off in a row, nothing to take.
  const md = holidaysFor(es, { region: 'ES-MD', types: ['Public'] });
  assert.deepEqual(bridgesOf(md, DEFAULT_WORKDAY, '2026-12-01', '2026-12-31'), []);
  // In Catalonia, take Monday the 7th: Saturday 5 to Tuesday 8.
  const ct = holidaysFor(es, { region: 'ES-CT', types: ['Public'] });
  const [b] = bridgesOf(ct, DEFAULT_WORKDAY, '2026-12-01', '2026-12-31');
  assert.deepEqual({ take: b!.take, from: b!.from, to: b!.to, length: b!.length }, { take: ['2026-12-07'], from: '2026-12-05', to: '2026-12-08', length: 4 });
  assert.deepEqual(b!.holidays.map((h) => h.date), ['2026-12-06', '2026-12-08']);
  // Working on Saturdays too: no bridge on Friday 2 January 2026 (Saturday is a working day).
  const sixDays = { days: [1, 2, 3, 4, 5, 6] };
  const national = holidaysFor(es, publicOnly);
  assert.ok(!bridgesOf(national, sixDays, '2026-01-01', '2026-01-31').some((x) => x.take[0] === '2026-01-02'));
  // Two days to take: Easter 2027 in Madrid (Thursday 25 and Friday 26 March off) has none; with a holiday on a Wednesday, two days make five.
  const wednesday = [{ date: '2027-06-09', names: ['Test'] }];
  assert.equal(weekdayOf('2027-06-09'), 3);
  assert.deepEqual(bridgesOf(wednesday, DEFAULT_WORKDAY, '2027-06-01', '2027-06-30', 1), []);
  const two = bridgesOf(wednesday, DEFAULT_WORKDAY, '2027-06-01', '2027-06-30', 2);
  assert.deepEqual(two.map((x) => [x.take.join(','), x.length]), [['2027-06-07,2027-06-08', 5], ['2027-06-10,2027-06-11', 5]]);
  // A day off of the user's own (a local holiday, Friday 11 December) joins the list and makes its weekend long without a bridge.
  const own = withOwnDaysOff(ct, ['2026-12-11', 'not a date', '2026-12-08']);
  const added = own.filter((h) => h.own);
  assert.deepEqual(added.map((h) => h.date), ['2026-12-11']);
  assert.deepEqual(added[0]!.names, []);
  // No working days at all: no bridges (and no endless walk).
  assert.deepEqual(bridgesOf(ct, { days: [] }, '2026-01-01', '2026-12-31'), []);
});

test('upcoming: from today, as far as asked', () => {
  const md = holidaysFor(es, { region: 'ES-MD', types: ['Public'] });
  assert.deepEqual(upcomingHolidays(md, '2026-12-08', 30).map((h) => h.date), ['2026-12-08', '2026-12-25', '2027-01-01', '2027-01-06']);
  assert.deepEqual(upcomingHolidays(md, '2026-12-09', 10), []);
  assert.equal(daysBetween('2026-12-08', '2027-01-06'), 29);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('the country from the language, when it names one', () => {
  assert.equal(countryOfLocale('es-ES'), 'ES');
  assert.equal(countryOfLocale('en-GB'), 'GB');
  assert.equal(countryOfLocale('es'), '');
  assert.equal(countryOfLocale('zh-Hant'), '');
  assert.equal(countryOfLocale('not a locale!'), '');
});
