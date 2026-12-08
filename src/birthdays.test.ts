// Birthdays out of real exports: Nextcloud 34's «Contact birthdays» calendar
// and address book (made with fictitious contacts in a throwaway Nextcloud),
// and the vCards of Gmail, Outlook, Evolution, the iPhone and Android that
// ez-vcard keeps as test data (fictitious «John Doe», BSD licence). The
// formats real files don't carry here (Apple's year left out, vCard 4
// without a year, titles of hand-made calendars) as the specs write them.
process.env.TZ = 'Europe/Madrid';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { components, mergeBirthdays, nameOfTitle, parseBirthdayCalendar, parseBirthdays, parseVcards, readDate, shownName, slimContacts, typedBirthdays, upcomingBirthdays } from './birthdays.ts';

const fx = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
const byName = (list: { name: string }[]) => list.map((b) => b.name).sort();

test('Nextcloud’s birthday calendar: names out of «🎂 Name (year)», the year from its own field, none when unknown', () => {
  const list = parseBirthdayCalendar(fx('nextcloud-contact-birthdays.ics'));
  assert.equal(list.length, 5);
  assert.deepEqual(list.find((b) => b.name === 'Ana García'), { name: 'Ana García', month: 12, day: 12, year: 1986 });
  assert.deepEqual(list.find((b) => b.name === 'Lena Schmidt'), { name: 'Lena Schmidt', month: 12, day: 24 });
  assert.deepEqual(list.find((b) => b.name === 'Sam Taylor'), { name: 'Sam Taylor', month: 2, day: 29, year: 2000 });
  assert.deepEqual(list.find((b) => b.name === '王芳'), { name: '王芳', month: 1, day: 15, year: 1979 });
  // The alarm inside each event is not the event: its description doesn't override the title.
  assert.ok(list.every((b) => !b.name.includes('🎂')));
});

test('Nextcloud’s calendar holds anniversaries and deaths too: only its birthdays are birthdays', () => {
  // As Nextcloud's BirthdayService writes them (apps/dav/lib/CalDAV/BirthdayService.php): «💍 Name (year)» and «Death of
  // Name (year)», and the forms of a database without 4-byte characters («Name (⚭2015)», «Name (*1990)»), each with its
  // X-NEXTCLOUD-BC-FIELD-TYPE. Fictitious people; written for the test, not recorded.
  const list = parseBirthdayCalendar(fx('nextcloud-contact-birthdays-anniversary-death.ics'));
  assert.deepEqual(list, [{ name: 'Ana García', month: 12, day: 12, year: 1986 }, { name: 'Luis Pérez', month: 3, day: 17, year: 1990 }]);
  // A hand-made «Aniversario de boda» is not the birthday of «boda».
  assert.deepEqual(nameOfTitle('Aniversario de boda'), { name: 'Aniversario de boda' });
});

test('the copy kept of contacts: names and dates only, the same birthdays read again; pictures never parsed', () => {
  for (const f of ['nextcloud-contacts.vcf', 'nextcloud-contact-birthdays.ics', 'nextcloud-contact-birthdays-anniversary-death.ics', 'ezvcard-john-doe-android.vcf', 'ezvcard-john-doe-gmail.vcf', 'ezvcard-john-doe-iphone.vcf', 'ezvcard-john-doe-ms-outlook.vcf', 'ezvcard-john-doe-evolution.vcf']) {
    const text = fx(f);
    const slim = slimContacts(text);
    assert.deepEqual(parseBirthdays(slim), parseBirthdays(text), f);
    assert.deepEqual(parseBirthdays(slim, { ageFromFirstYear: true }), parseBirthdays(text, { ageFromFirstYear: true }), f);
    assert.ok(!/^(?:[^:\r\n]*\.)?(?:PHOTO|TEL|ADR|EMAIL|NOTE|URL)[;:]/im.test(slim), f);
  }
  // A contact with a picture of 4 MB: some 150 bytes kept, and the picture not split into properties.
  const big = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:Ana García', 'N:García;Ana;;;', 'BDAY:1986-12-12', `PHOTO;ENCODING=b;TYPE=JPEG:${'A'.repeat(4 * 1024 * 1024)}`, 'TEL;TYPE=CELL:+34 600 000 000', 'END:VCARD', ''].join('\r\n');
  assert.ok(slimContacts(big).length < 200, String(slimContacts(big).length));
  assert.deepEqual(components(big, 'VCARD')[0]!.map((p) => p.name), ['VERSION', 'FN', 'N', 'BDAY', 'TEL']);
  assert.deepEqual(parseBirthdays(slimContacts(big)), [{ name: 'Ana García', given: 'Ana', month: 12, day: 12, year: 1986 }]);
});

test('Nextcloud’s address book: the contacts with a birthday, vCard 3 and 4, the given name kept', () => {
  const list = parseVcards(fx('nextcloud-contacts.vcf'));
  assert.deepEqual(byName(list), ['Ana García', 'Lena Schmidt', 'Luis Pérez', 'Sam Taylor', '王芳']);
  assert.deepEqual(list.find((b) => b.name === 'Lena Schmidt'), { name: 'Lena Schmidt', given: 'Lena', month: 12, day: 24 });
  assert.deepEqual(list.find((b) => b.name === '王芳'), { name: '王芳', given: '芳', month: 1, day: 15, year: 1979 });
  // Both read from the same Nextcloud: one person each.
  const both = mergeBirthdays([parseBirthdayCalendar(fx('nextcloud-contact-birthdays.ics')), list]);
  assert.equal(both.length, 5);
  assert.equal(both.find((b) => b.name === 'Ana García')!.given, 'Ana');
});

test('vCards of Gmail, Outlook, Evolution and the iPhone: the four ways they write the date', () => {
  const john = (file: string) => parseVcards(fx(file));
  assert.deepEqual(john('ezvcard-john-doe-gmail.vcf'), [{ name: 'Mr. John Richter, James Doe Sr.', given: 'John', month: 3, day: 22, year: 1980 }]);
  assert.deepEqual(john('ezvcard-john-doe-ms-outlook.vcf'), [{ name: 'Mr. John Richter James Doe Sr.', given: 'John', month: 3, day: 22, year: 1980 }]);
  assert.deepEqual(john('ezvcard-john-doe-evolution.vcf'), [{ name: 'Mr. John Richter, James Doe Sr.', given: 'John', month: 3, day: 22, year: 1980 }]);
  // `BDAY;value=date:2012-06-06`, and a photo of 45 kB folded over hundreds of lines.
  assert.deepEqual(john('ezvcard-john-doe-iphone.vcf'), [{ name: 'Mr. John Richter James Doe Sr.', given: 'John', month: 6, day: 6, year: 2012 }]);
  assert.equal(shownName(john('ezvcard-john-doe-gmail.vcf')[0]!, true), 'John');
});

test('Android’s vCard 2.1: quoted-printable names with soft line breaks, and no birthdays', () => {
  const text = fx('ezvcard-john-doe-android.vcf');
  const cards = components(text, 'VCARD');
  assert.equal(cards.length, 6);
  const fn = cards[3]!.find((p) => p.name === 'FN')!;
  assert.equal(fn.value, 'Ñ Ñ Ñ Ñ Ñ Ñ Ñ Ñ Ñ Ñ Ñ');
  assert.deepEqual(parseVcards(text), []);
});

test('dates as contacts write them, the year when there is one', () => {
  assert.deepEqual(readDate('1985-04-12'), { year: 1985, month: 4, day: 12 });
  assert.deepEqual(readDate('19850412'), { year: 1985, month: 4, day: 12 });
  assert.deepEqual(readDate('1985-04-12T00:00:00Z'), { year: 1985, month: 4, day: 12 });
  assert.deepEqual(readDate('--0412'), { month: 4, day: 12 });
  assert.deepEqual(readDate('--04-12'), { month: 4, day: 12 });
  // Apple: a placeholder year, said so.
  assert.deepEqual(readDate('1604-04-12', '1604'), { month: 4, day: 12 });
  assert.equal(readDate('circa 1800'), null);
  assert.equal(readDate('1985-02-30'), null);
  assert.equal(readDate('1985-02-29'), null);
  assert.deepEqual(readDate('--0229'), { month: 2, day: 29 });
  const apple = 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Park;Kim;;;\r\nFN:Kim Park\r\nBDAY;X-APPLE-OMIT-YEAR=1604:1604-04-12\r\nEND:VCARD\r\n';
  assert.deepEqual(parseBirthdays(apple), [{ name: 'Kim Park', given: 'Kim', month: 4, day: 12 }]);
});

test('names out of the titles of birthday calendars, in the five languages and a few habits', () => {
  const cases: [string, { name: string; year?: number }][] = [
    ['🎂 Ana García (1986)', { name: 'Ana García', year: 1986 }],
    ['🎂 Lena Schmidt', { name: 'Lena Schmidt' }],
    ["Alex's birthday", { name: 'Alex' }],
    ['Alex’s Birthday', { name: 'Alex' }],
    ['Birthday: Alex', { name: 'Alex' }],
    ['Alex - Birthday', { name: 'Alex' }],
    ['Cumpleaños de Luis', { name: 'Luis' }],
    ['Cumple Marta (*1990)', { name: 'Marta', year: 1990 }],
    ['Geburtstag von Jonas', { name: 'Jonas' }],
    ['Mia hat Geburtstag', { name: 'Mia' }],
    ['王芳的生日', { name: '王芳' }],
    ['李伟 生日', { name: '李伟' }],
    ['Grandma', { name: 'Grandma' }],
  ];
  for (const [title, want] of cases) assert.deepEqual(nameOfTitle(title), want, title);
});

test('a calendar of one’s own: yearly events, the first year as the year of birth only if asked', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART;VALUE=DATE:19900317',
    'RRULE:FREQ=YEARLY',
    'SUMMARY:Cumpleaños de Luis',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;VALUE=DATE:20230601',
    'RRULE:FREQ=YEARLY;BYMONTH=6',
    'SUMMARY:Alex\'s birthday',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;VALUE=DATE:20230701',
    'SUMMARY:Cancelled party',
    'STATUS:CANCELLED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  assert.deepEqual(parseBirthdayCalendar(ics), [{ name: 'Luis', month: 3, day: 17 }, { name: 'Alex', month: 6, day: 1 }]);
  assert.deepEqual(parseBirthdayCalendar(ics, { ageFromFirstYear: true }), [{ name: 'Luis', month: 3, day: 17, year: 1990 }, { name: 'Alex', month: 6, day: 1, year: 2023 }]);
  assert.deepEqual(parseBirthdays('not a calendar'), []);
});

test('typed in: name and date, with or without the year', () => {
  assert.deepEqual(typedBirthdays({ ' Ana ': '1986-12-12', Lena: '12-24', Kim: '--4-1', Nobody: 'soon', '': '2000-01-01' }), [
    { name: 'Ana', year: 1986, month: 12, day: 12 },
    { name: 'Lena', month: 12, day: 24 },
    { name: 'Kim', month: 4, day: 1 },
  ]);
});

test('the next ones from today, the age they turn, 29 February on the 28th in other years', () => {
  const list = mergeBirthdays([parseVcards(fx('nextcloud-contacts.vcf'))]);
  // Tuesday 8 December 2026, mid-morning in Madrid.
  const now = Date.parse('2026-12-08T10:00:00+01:00');
  const month = upcomingBirthdays(list, now, 30);
  assert.deepEqual(month.map((u) => [u.b.name, u.date, u.inDays, u.age]), [
    ['Luis Pérez', '2026-12-08', 0, 36],
    ['Ana García', '2026-12-12', 4, 40],
    ['Lena Schmidt', '2026-12-24', 16, undefined],
  ]);
  const year = upcomingBirthdays(list, now, 366);
  assert.deepEqual(year.slice(3).map((u) => [u.b.name, u.date, u.age]), [
    ['王芳', '2027-01-15', 48],
    ['Sam Taylor', '2027-02-28', 27],
  ]);
  // Yesterday's is next year's; late in the evening it is still today.
  assert.equal(upcomingBirthdays(list, Date.parse('2026-12-08T23:59:00+01:00'), 0)[0]!.b.name, 'Luis Pérez');
  assert.deepEqual(upcomingBirthdays(list, Date.parse('2026-12-09T00:01:00+01:00'), 3).map((u) => u.b.name), ['Ana García']);
  // In a leap year, the 29th.
  assert.equal(upcomingBirthdays(list, Date.parse('2028-02-20T10:00:00+01:00'), 30).find((u) => u.b.name === 'Sam Taylor')!.date, '2028-02-29');
});
