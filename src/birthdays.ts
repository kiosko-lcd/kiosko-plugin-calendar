/**
 * Birthdays out of contacts (vCard: Google Contacts, iCloud, Outlook,
 * Nextcloud, a phone's export) and out of birthday calendars (iCalendar: the
 * yearly all-day events of Nextcloud's «Contact birthdays», or a calendar of
 * one's own), and the next ones from today, with the age each one turns.
 *
 * Both formats share their grammar (RFC 6350 and RFC 5545: folded lines,
 * `NAME;PARAM=x:value`), so one small reader serves both; a birthday needs
 * no time zones nor repeating rules beyond "every year on this day".
 *
 * Names are the user's contacts: they go to the screen, never to the log.
 */
import { addDays, daysBetween, isLeap, todayKey } from './dates.ts';

export interface Birthday {
  /** As the contact or the event names them. */
  name: string;
  /** The given name, when the contact says which one it is. */
  given?: string;
  month: number;
  day: number;
  /** The year of birth, when known: the age comes from it. */
  year?: number;
}

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** Decodes vCard 2.1's quoted-printable (phones still export it) as UTF-8. */
function quotedPrintable(s: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(...Buffer.from(s[i]!, 'utf8'));
  }
  return Buffer.from(bytes).toString('utf8');
}

/** Text values: `\,` `\;` `\n` `\\` unescaped. */
const unescape = (s: string) => s.replace(/\\([nN,;:\\])/g, (_, c: string) => (c === 'n' || c === 'N' ? ' ' : c));

/**
 * The components of a vCard or iCalendar text (`VCARD`, `VEVENT`), each as
 * its properties. Folded lines are joined (a line starting with a space or
 * a tab continues the one before), and so are quoted-printable soft breaks
 * (a value ending in `=`).
 */
function logicalLines(text: string): string[] {
  const raw = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const lines: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    let line = raw[i]!;
    if (/ENCODING=QUOTED-PRINTABLE/i.test(line.slice(0, line.indexOf(':') + 1 || undefined))) {
      while (line.endsWith('=') && i + 1 < raw.length) line = line.slice(0, -1) + raw[++i]!;
    }
    lines.push(line);
  }
  return lines;
}

/** A line's property name, without Apple's group (`item1.BDAY` → `BDAY`); '' for no property. */
function nameOf(line: string): string {
  const colon = line.indexOf(':');
  if (colon <= 0) return '';
  return line.slice(0, colon).split(';')[0]!.replace(/^[^.]*\./, '').toUpperCase();
}

/** Pictures, sounds and keys: what makes a contacts file big, and nothing a birthday needs. */
const BULKY = new Set(['PHOTO', 'LOGO', 'SOUND', 'KEY', 'ATTACH']);

/** What a birthday is read from: the rest of a contact (phones, addresses, notes, pictures) is never kept. */
const NEEDED = new Set(['BEGIN', 'END', 'VERSION', 'FN', 'N', 'NICKNAME', 'BDAY', 'DTSTART', 'RRULE', 'SUMMARY', 'STATUS', 'X-NEXTCLOUD-BC-FIELD-TYPE', 'X-NEXTCLOUD-BC-YEAR', 'X-NEXTCLOUD-BC-UNKNOWN-YEAR']);

/**
 * Contacts or a birthday calendar down to what its birthdays are read from
 * (names, dates, the calendar's own fields), one property a line: the copy
 * kept on disk, a few kilobytes where the address answered megabytes of
 * pictures, and none of the contacts' phones, addresses or notes. Read
 * again, it gives the same birthdays.
 */
export function slimContacts(text: string): string {
  return `${logicalLines(text).filter((l) => NEEDED.has(nameOf(l))).join('\r\n')}\r\n`;
}

export function components(text: string, kind: 'VCARD' | 'VEVENT'): Prop[][] {
  // A picture's base64 (megabytes, at times) is never split into parameters nor decoded.
  const lines = logicalLines(text).filter((l) => !BULKY.has(nameOf(l)));
  const out: Prop[][] = [];
  let current: Prop[] | null = null;
  let depth = 0;
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const head = line.slice(0, colon);
    let value = line.slice(colon + 1);
    const [rawName, ...rawParams] = head.split(';');
    // `item1.X-ABDATE`: Apple's groups.
    const name = rawName!.replace(/^[^.]*\./, '').toUpperCase();
    if (name === 'BEGIN') {
      if (value.trim().toUpperCase() === kind && !current) {
        current = [];
        depth = 0;
      } else if (current) depth++;
      continue;
    }
    if (name === 'END') {
      if (current && depth === 0 && value.trim().toUpperCase() === kind) {
        out.push(current);
        current = null;
      } else if (current) depth--;
      continue;
    }
    // Properties of a nested component (an alarm inside an event) are not the event's.
    if (!current || depth > 0) continue;
    const params: Record<string, string> = {};
    for (const p of rawParams) {
      const eq = p.indexOf('=');
      // vCard 2.1 writes bare types: `TEL;CELL`.
      if (eq < 0) params[p.toUpperCase()] = '';
      else params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
    }
    if ((params.ENCODING ?? '').toUpperCase() === 'QUOTED-PRINTABLE') value = quotedPrintable(value);
    current.push({ name, params, value });
  }
  return out;
}

const first = (props: Prop[], name: string) => props.find((p) => p.name === name);

/**
 * A birthday's date as contacts write it: `1985-04-12`, `19850412`,
 * `1985-04-12T00:00:00Z`, and without the year `--0412` or `--04-12`
 * (vCard 4); Apple writes `1604-04-12` and says the year is a placeholder
 * with `X-APPLE-OMIT-YEAR=1604`. Text ("circa 1800") is not a date.
 */
export function readDate(value: string, omitYear?: string): { year?: number; month: number; day: number } | null {
  const v = value.trim();
  let m = /^--(\d{2})-?(\d{2})$/.exec(v);
  if (m) return valid(undefined, Number(m[1]), Number(m[2]));
  m = /^(\d{4})-?(\d{2})-?(\d{2})(?:[T ].*)?$/.exec(v);
  if (!m) return null;
  const year = Number(m[1]);
  const known = omitYear === undefined || Number(omitYear) !== year;
  return valid(known && year > 1800 ? year : undefined, Number(m[2]), Number(m[3]));
}

function valid(year: number | undefined, month: number, day: number) {
  if (month < 1 || month > 12 || day < 1) return null;
  const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
  if (day > max) return null;
  if (year !== undefined && month === 2 && day === 29 && !isLeap(year)) return null;
  return { ...(year !== undefined ? { year } : {}), month, day };
}

/** The contacts with a birthday, from a vCard file (any version, any number of cards). */
export function parseVcards(text: string): Birthday[] {
  const out: Birthday[] = [];
  for (const card of components(text, 'VCARD')) {
    const bday = first(card, 'BDAY');
    if (!bday) continue;
    const date = readDate(bday.value, bday.params['X-APPLE-OMIT-YEAR']);
    if (!date) continue;
    const n = first(card, 'N')?.value.split(/(?<!\\);/).map((s) => unescape(s).trim()) ?? [];
    const given = n[1] ?? '';
    const fn = unescape(first(card, 'FN')?.value ?? '').trim();
    const name = fn || [given, n[0]].filter(Boolean).join(' ') || unescape(first(card, 'NICKNAME')?.value ?? '').trim();
    if (!name) continue;
    out.push({ name, ...(given ? { given } : {}), ...date });
  }
  return out;
}

/**
 * A name out of a birthday event's title: «🎂 Ana García (1986)»
 * (Nextcloud), «Ana's birthday», «Birthday: Ana», «Cumpleaños de Ana»,
 * «Cumple Ana», «Geburtstag von Ana», «Ana hat Geburtstag», «Ana的生日»,
 * «Ana 生日»; and the year in brackets, if it says one.
 */
export function nameOfTitle(title: string): { name: string; year?: number } {
  let s = title.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').trim();
  let year: number | undefined;
  const y = /\s*\(\*?\s*(\d{4})\s*\)\s*$/.exec(s);
  if (y) {
    year = Number(y[1]);
    s = s.slice(0, y.index).trim();
  }
  const patterns = [
    /^(.+?)[’'`]s?\s+birthday$/i,
    /^(?:birthday|bday|b-day)\s*[:\-–—]?\s+(?:of\s+)?(.+)$/i,
    /^(.+?)\s*[\-–—:]\s*(?:birthday|cumpleaños|geburtstag)$/i,
    // Not «aniversario»: an anniversary is not a birthday («Aniversario de boda» is nobody's).
    /^(?:cumpleaños|cumple)\s+(?:de\s+)?(.+)$/i,
    /^(?:geburtstag)\s*[:\-–—]?\s+(?:von\s+)?(.+)$/i,
    /^(.+?)\s+(?:hat|feiert)\s+geburtstag$/i,
    /^(.+?)\s*(?:的)?\s*生日$/,
    /^生日\s*[:：]?\s*(.+)$/,
  ];
  for (const p of patterns) {
    const m = p.exec(s);
    if (m?.[1]?.trim()) {
      s = m[1].trim();
      break;
    }
  }
  return { name: s, ...(year && year > 1800 ? { year } : {}) };
}

/**
 * Birthdays out of a birthday calendar: each all-day event that repeats
 * every year (or happens once, on its own date). The year of birth is
 * Nextcloud's `X-NEXTCLOUD-BC-YEAR`, or the one in the title's brackets;
 * with `ageFromFirstYear`, the year a yearly series starts (as calendars made
 * from contacts do; not those started the day they were typed in).
 * Nextcloud's «Contact birthdays» also holds wedding anniversaries («💍 Ana
 * García (2015)») and deaths («Death of Ana García»): only its birthdays
 * (`X-NEXTCLOUD-BC-FIELD-TYPE:BDAY`) are birthdays.
 */
export function parseBirthdayCalendar(text: string, o: { ageFromFirstYear?: boolean } = {}): Birthday[] {
  const out: Birthday[] = [];
  for (const ev of components(text, 'VEVENT')) {
    if ((first(ev, 'STATUS')?.value ?? '').toUpperCase() === 'CANCELLED') continue;
    const field = first(ev, 'X-NEXTCLOUD-BC-FIELD-TYPE')?.value.trim().toUpperCase();
    if (field && field !== 'BDAY') continue;
    const start = first(ev, 'DTSTART');
    if (!start) continue;
    const date = readDate(start.value.slice(0, 8));
    if (!date) continue;
    const yearly = /FREQ=YEARLY/i.test(first(ev, 'RRULE')?.value ?? '');
    const title = nameOfTitle(unescape(first(ev, 'SUMMARY')?.value ?? ''));
    if (!title.name) continue;
    const unknown = first(ev, 'X-NEXTCLOUD-BC-UNKNOWN-YEAR')?.value === '1';
    const ncYear = Number(first(ev, 'X-NEXTCLOUD-BC-YEAR')?.value);
    const year = unknown ? undefined : Number.isFinite(ncYear) && ncYear > 1800 ? ncYear : (title.year ?? (yearly && o.ageFromFirstYear ? date.year : undefined));
    out.push({ name: title.name, month: date.month, day: date.day, ...(year ? { year } : {}) });
  }
  return out;
}

/** Contacts or a calendar, whichever the text is; anything else, nothing. */
export function parseBirthdays(text: string, o: { ageFromFirstYear?: boolean } = {}): Birthday[] {
  if (/BEGIN:VCARD/i.test(text)) return parseVcards(text);
  if (/BEGIN:VCALENDAR/i.test(text)) return parseBirthdayCalendar(text, o);
  return [];
}

/** Lower case and without accents nor spaces at the ends: one person in two lists is one person. */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** One entry per person and day (the same contact in a calendar and a file), the one that knows the year kept. */
export function mergeBirthdays(lists: readonly (readonly Birthday[])[]): Birthday[] {
  const by = new Map<string, Birthday>();
  for (const b of lists.flat()) {
    const key = `${fold(b.name)}|${b.month}|${b.day}`;
    const had = by.get(key);
    if (!had || (had.year === undefined && b.year !== undefined) || (!had.given && b.given && had.year === b.year)) by.set(key, { ...had, ...b });
  }
  return [...by.values()].sort((a, b) => a.month - b.month || a.day - b.day || a.name.localeCompare(b.name));
}

/**
 * Typed-in birthdays (the source's list): «Name» → `1985-04-12`, or
 * `04-12` / `--04-12` without the year. Lines that aren't dates are left out.
 */
export function typedBirthdays(map: Record<string, string> | undefined): Birthday[] {
  const out: Birthday[] = [];
  for (const [rawName, rawDate] of Object.entries(map ?? {})) {
    const name = rawName.trim();
    const v = String(rawDate ?? '').trim();
    const md = v.replace(/^--/, '');
    const date = /^\d{1,2}-\d{1,2}$/.test(md) ? readDate(`--${md.split('-').map((x) => x.padStart(2, '0')).join('-')}`) : readDate(v);
    if (name && date) out.push({ name, ...date });
  }
  return out;
}

export interface Upcoming {
  b: Birthday;
  /** The day it falls on this time (`YYYY-MM-DD`); 29 February is kept on the 28th in other years. */
  date: string;
  /** 0 today, 1 tomorrow… */
  inDays: number;
  /** The age turned that day, when the year is known. */
  age?: number;
}

/** The birthdays from today (included) to `days` ahead, in order. */
export function upcomingBirthdays(list: readonly Birthday[], now: number, days: number): Upcoming[] {
  const today = todayKey(now);
  const year = Number(today.slice(0, 4));
  const until = addDays(today, Math.max(0, days));
  const out: Upcoming[] = [];
  for (const b of list) {
    for (const y of [year, year + 1]) {
      const day = b.month === 2 && b.day === 29 && !isLeap(y) ? 28 : b.day;
      const date = `${y}-${String(b.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (date < today) continue;
      if (date <= until) {
        const age = b.year !== undefined && y > b.year ? y - b.year : undefined;
        out.push({ b, date, inDays: daysBetween(today, date), ...(age !== undefined ? { age } : {}) });
      }
      break;
    }
  }
  return out.sort((a, b) => a.inDays - b.inDays || a.b.name.localeCompare(b.b.name));
}

/** The name to show: the whole one, or only the given name (for a screen others see). */
export const shownName = (b: Birthday, firstOnly: boolean): string => (firstOnly ? b.given || b.name.split(/\s+/)[0] || b.name : b.name);
