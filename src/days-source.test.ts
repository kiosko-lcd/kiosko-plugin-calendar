// The birthdays and holidays sources: what they ask, how little (Nager.Date's
// answers served from the recorded ones, a contacts address behind Basic
// authentication on a local server, files that change), what they keep on
// disk, and that no address, password or path reaches the log or an error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBaseContext, createHttp, errorMessage, validate } from '@kiosko/sdk';
import { birthdays, holidays, http, HOLIDAYS_KEEP_MS, resetHolidaysRest } from './days-source.ts';
import type { HolidaysData } from './days-demo.ts';
import { AGENT } from './version.ts';

const MIN = 60_000;
const DAY = 86_400_000;
const fx = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
const now = Date.parse('2026-12-08T10:00:00+01:00');

/** Nager.Date as recorded; Taiwan answers 204, as it does. Every request noted, with its User-Agent. */
function fakeNager(o: { fail?: number; retryAfter?: string } = {}) {
  const asked: { url: string; agent: string }[] = [];
  const fetch = (async (url: string, init?: RequestInit) => {
    asked.push({ url, agent: String((init?.headers as Record<string, string>)['User-Agent']) });
    if (o.fail) return new Response('busy', { status: o.fail, headers: o.retryAfter ? { 'Retry-After': o.retryAfter } : {} });
    const m = /\/Holidays\/([A-Z]{2})\/(\d{4})$/.exec(url);
    if (m?.[1] === 'TW') return new Response(null, { status: 204 });
    if (m?.[1] === 'XX') return new Response('{"title":"Not Found"}', { status: 404 });
    try {
      return new Response(fx(`nager-${m![1]}-${m![2]}.json`), { status: 200, headers: { 'content-type': 'application/json' } });
    } catch {
      return new Response('[]', { status: 200 });
    }
  }) as typeof globalThis.fetch;
  return { asked, client: createHttp({ agent: AGENT, fetch, now: () => now }) };
}

const holidaysCtx = (dataDir: string, options: object, at = now, o: { locale?: string; logs?: string[] } = {}) => ({
  ...createBaseContext({ now: at, dataDir, ...(o.locale ? { locale: o.locale } : {}), log: (m: string) => void o.logs?.push(m) }),
  options: validate(holidays.options!, options).value,
  signal: new AbortController().signal,
  intervalMs: 6 * 60 * MIN,
  timeoutMs: 30_000,
});

test('holidays: this year’s and the next’s, asked once a week at most, as Kiosko and nobody else', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'calendar-holidays-'));
  const nager = fakeNager();
  http.set(nager.client);
  resetHolidaysRest();
  try {
    const data = (await holidays.read!(holidaysCtx(dir, { country: 'es', region: 'md' }))) as HolidaysData;
    assert.deepEqual(nager.asked.map((a) => a.url), ['https://nagerholidays.com/api/v4/Holidays/ES/2026', 'https://nagerholidays.com/api/v4/Holidays/ES/2027']);
    assert.ok(nager.asked.every((a) => a.agent === `${AGENT} Kiosko (+https://kioskolcd.dev)`), nager.asked[0]!.agent);
    assert.equal(data.country, 'ES');
    assert.equal(data.region, 'ES-MD');
    assert.ok(data.holidays.some((h) => h.date === '2026-12-07' && h.regional));
    assert.ok(data.holidays.some((h) => h.date === '2027-12-08'));
    assert.equal(data.regions.length, 17);
    assert.ok(data.names.includes('Immaculate Conception'));
    assert.deepEqual(readdirSync(dir).sort(), ['holidays-ES-2026.json', 'holidays-ES-2027.json']);
    // A day later, and after a restart (nothing in memory but the files): nothing asked.
    await holidays.read!(holidaysCtx(dir, { country: 'ES', region: 'ES-MD' }, now + DAY));
    assert.equal(nager.asked.length, 2);
    // A week later, asked again; if Nager.Date fails then, the copy on disk serves, said once in the log.
    const down = fakeNager({ fail: 503 });
    http.set(down.client);
    const logs: string[] = [];
    const later = (await holidays.read!(holidaysCtx(dir, { country: 'ES', region: 'ES-MD' }, now + HOLIDAYS_KEEP_MS + DAY, { logs }))) as HolidaysData;
    assert.equal(down.asked.length, 2);
    assert.ok(later.holidays.some((h) => h.date === '2026-12-25'));
    assert.match(logs.join('\n'), /copy on disk/);
  } finally {
    http.set(undefined);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('holidays: a country without data, an unknown one, none chosen, and Nager.Date asking to wait', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'calendar-holidays-'));
  resetHolidaysRest();
  try {
    http.set(fakeNager().client);
    await assert.rejects(holidays.read!(holidaysCtx(dir, { country: 'TW' })), (err) => {
      assert.match(errorMessage(err, 'en'), /Nager\.Date has no holidays for TW/);
      assert.match(errorMessage(err, 'zh-TW'), /沒有 TW 的節假日/);
      return true;
    });
    await assert.rejects(holidays.read!(holidaysCtx(dir, { country: 'XX' })), /no holidays for XX/);
    await assert.rejects(holidays.read!(holidaysCtx(dir, {})), (err) => {
      assert.match(errorMessage(err, 'es'), /Sin país/);
      return true;
    });
    // Without a country, the one the language names.
    const de = (await holidays.read!(holidaysCtx(dir, {}, now, { locale: 'de-DE' }))) as HolidaysData;
    assert.equal(de.country, 'DE');
    // 429 with Retry-After: no copy, so it fails; and it is not asked again before the time it said.
    const busy = fakeNager({ fail: 429, retryAfter: '3600' });
    http.set(busy.client);
    await assert.rejects(holidays.read!(holidaysCtx(dir, { country: 'FR' })), /no holidays of FR yet/);
    const asked = busy.asked.length;
    await assert.rejects(holidays.read!(holidaysCtx(dir, { country: 'FR' }, now + 10 * MIN)));
    assert.equal(busy.asked.length, asked);
  } finally {
    http.set(undefined);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('holidays: the countries to choose from, named in the language of the editor', () => {
  const countries = holidays.choices!.countries!(undefined as never, { locale: 'es', t: () => '' });
  assert.ok(countries.some((c) => c.value === 'ES' && c.label === 'España (ES)'));
  assert.ok(holidays.choices!.countries!(undefined as never, { locale: 'zh-Hant', t: () => '' }).some((c) => c.value === 'HK' && /香港/.test(c.label!)));
  const data = { regions: ['ES-MD'], names: ['Labour Day'] } as HolidaysData;
  assert.deepEqual(holidays.choices!.regions!(data, { locale: 'en', t: () => '' }), [{ value: 'ES-MD' }]);
  assert.deepEqual(holidays.choices!.names!(data, { locale: 'en', t: () => '' }), [{ value: 'Labour Day' }]);
});

const birthdaysCtx = (dir: string, options: object, logs?: string[]) => ({
  ...createBaseContext({ now, dataDir: dir, cacheDir: dir, log: (m: string) => void logs?.push(m) }),
  options: validate(birthdays.options!, options).value,
  signal: new AbortController().signal,
  intervalMs: 6 * 60 * MIN,
  timeoutMs: 30_000,
});

test('birthdays: nothing to read is said, in the user’s language, without touching anything', async () => {
  await assert.rejects(birthdays.read!(birthdaysCtx('/nonexistent', {})), (err) => {
    assert.match(errorMessage(err, 'es'), /Sin cumpleaños/);
    assert.match(errorMessage(err, 'zh-CN'), /没有生日/);
    return true;
  });
});

test('birthdays: a contacts file, read again only when it changes; a missing one said without its path', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'calendar-birthdays-'));
  const file = join(dir, 'contacts.vcf');
  writeFileSync(file, fx('nextcloud-contacts.vcf'));
  const logs: string[] = [];
  try {
    const options = { files: [file, join(dir, 'missing.vcf')], people: { Grandma: '1950-12-20', Ana: '1986-12-12' } };
    const first = await birthdays.read!(birthdaysCtx(dir, options, logs));
    // The five of the file and the two typed in, by date.
    assert.deepEqual(first.map((b) => b.name), ['王芳', 'Sam Taylor', 'Luis Pérez', 'Ana', 'Ana García', 'Grandma', 'Lena Schmidt']);
    assert.ok(logs.some((l) => /could not read file 2 of 2: ENOENT/.test(l)), logs.join('\n'));
    assert.ok(logs.every((l) => !l.includes(dir)), 'no path in the log');
    const again = await birthdays.read!(birthdaysCtx(dir, options));
    assert.deepEqual(again, first);
    // Changed: read again.
    writeFileSync(file, fx('ezvcard-john-doe-gmail.vcf'));
    utimesSync(file, new Date(now), new Date(now + 5000));
    const changed = await birthdays.read!(birthdaysCtx(dir, options));
    assert.ok(changed.some((b) => b.given === 'John'));
    assert.ok(!changed.some((b) => b.name === 'Luis Pérez'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('birthdays: an address with a user and password (Nextcloud’s export) goes as Basic authentication, never in a message', async () => {
  const seen: { url?: string; auth?: string }[] = [];
  const server = createServer((req, res) => {
    seen.push({ url: req.url ?? '', auth: req.headers.authorization ?? '' });
    if (req.headers.authorization !== `Basic ${Buffer.from('admin:s3cr@t pass').toString('base64')}`) return void res.writeHead(401).end();
    if (req.url === '/remote.php/dav/addressbooks/users/admin/contacts?export') return void res.writeHead(200, { 'content-type': 'text/vcard' }).end(fx('nextcloud-contacts.vcf'));
    if (req.url === '/remote.php/dav/calendars/admin/contact_birthdays?export') return void res.writeHead(200, { 'content-type': 'text/calendar' }).end(fx('nextcloud-contact-birthdays.ics'));
    res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Nextcloud</title>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const base = `http://admin:s3cr%40t%20pass@127.0.0.1:${port}`;
  const dir = mkdtempSync(join(tmpdir(), 'calendar-birthdays-'));
  const logs: string[] = [];
  try {
    const got = await birthdays.read!(birthdaysCtx(dir, { addresses: [`${base}/remote.php/dav/addressbooks/users/admin/contacts?export`, `${base}/remote.php/dav/calendars/admin/contact_birthdays?export`] }, logs));
    assert.equal(got.length, 5, 'the same five people in both');
    assert.ok(seen.every((s) => !s.url!.includes('s3cr')), 'the password never in the request line');
    assert.equal(readdirSync(dir).filter((f) => f.startsWith('contacts-')).length, 2, 'a copy of each on disk');
    // The copies keep names and dates only: no phone, no UID, nothing else of the contacts.
    for (const f of readdirSync(dir).filter((f) => f.startsWith('contacts-') && f.endsWith('.ics'))) {
      const kept = readFileSync(join(dir, f), 'utf8');
      assert.ok(!/^(?:TEL|UID|EMAIL|ADR|PHOTO)[;:]/m.test(kept), kept);
      assert.match(kept, /^BDAY:|^DTSTART/m);
    }
    // A wrong password and a web page: said without the address nor the password.
    const bad = `http://admin:wrong@127.0.0.1:${port}/remote.php/dav/addressbooks/users/admin/contacts?export`;
    const page = `${base}/index.php`;
    await assert.rejects(birthdays.read!(birthdaysCtx(dir, { addresses: [bad, page] }, logs)), /none of the contacts could be read/);
    assert.ok(logs.some((l) => /contacts address 1 of 2: HTTP 401/.test(l)), logs.join('\n'));
    assert.ok(logs.some((l) => /contacts address 2 of 2: the address returns a web page/.test(l)), logs.join('\n'));
    assert.ok(logs.every((l) => !l.includes('s3cr') && !l.includes('wrong') && !l.includes(String(port))), logs.join('\n'));
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
