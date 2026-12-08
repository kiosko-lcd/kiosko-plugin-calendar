/**
 * The two sources of the days that are not meetings:
 *
 *   - `calendar/birthdays`: the user's contacts (vCard files or addresses,
 *     as Google Contacts, iCloud, Outlook, Nextcloud or a phone export them),
 *     birthday calendars (iCalendar) and birthdays typed in. Read every six
 *     hours; a file only when it changed; an address with its copy on disk.
 *   - `calendar/holidays`: the country's and the region's holidays from
 *     Nager.Date (no key), this year's and the next's, each asked at most
 *     once a week (as the service's own cache says) and kept in the plugin's
 *     data folder, so a restart asks nothing.
 */
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHttp, defineSource, HttpError, PluginError, t, type HttpClient } from '@kiosko/sdk';
import { mergeBirthdays, parseBirthdays, slimContacts, typedBirthdays, type Birthday } from './birthdays.ts';
import { todayKey } from './dates.ts';
import { demoBirthdays, demoHolidays, type HolidaysData } from './days-demo.ts';
import { L, TYPE_LABELS } from './days-words.ts';
import { fetchAll } from './feed.ts';
import { COUNTRIES, countryOfLocale, HOLIDAY_TYPES, holidaysFor, holidaysUrl, parseNager, regionCode, regionsOf, type NagerHoliday } from './holidays.ts';
import { icsUrls } from './ics.ts';
import { AGENT } from './version.ts';

export const BIRTHDAYS = 'calendar/birthdays';
export const HOLIDAYS = 'calendar/holidays';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** A contacts export with photos can be big; beyond this it is not read. */
const MAX_FILE = 32 * 1024 * 1024;

/** Each file's birthdays, kept while the file doesn't change (by size and time). */
const files = new Map<string, { size: number; mtimeMs: number; list: Birthday[] }>();

function readContactsFile(path: string, ageFromFirstYear: boolean): Birthday[] {
  const full = path.startsWith('~/') ? join(homedir(), path.slice(2)) : path;
  const st = statSync(full);
  if (!st.isFile()) throw new Error('not a file');
  if (st.size > MAX_FILE) throw new Error(`bigger than ${MAX_FILE / 1024 / 1024} MB`);
  const key = `${full}|${ageFromFirstYear}`;
  const kept = files.get(key);
  if (kept && kept.size === st.size && kept.mtimeMs === st.mtimeMs) return kept.list;
  const list = parseBirthdays(readFileSync(full, 'utf8'), { ageFromFirstYear });
  files.set(key, { size: st.size, mtimeMs: st.mtimeMs, list });
  return list;
}

/** Contacts or a calendar; anything else, why not (never the address). */
function contactsProblem(body: string): string | null {
  if (/BEGIN:(VCARD|VCALENDAR)/i.test(body)) return null;
  return /^\s*<(!doctype|html)/i.test(body) ? 'the address returns a web page, not contacts (vCard) nor a calendar (ICS)' : 'the answer is neither contacts (vCard) nor a calendar (ICS)';
}

export const birthdays = defineSource({
  id: 'birthdays',
  name: L('Birthdays', 'Cumpleaños', 'Geburtstage', '生日', '生日'),
  description: L(
    'Birthdays from your contacts (a vCard file or address: Google Contacts, iCloud, Outlook, Nextcloud, your phone), from a birthday calendar (ICS) or typed in, with the year of birth when known.',
    'Los cumpleaños de tus contactos (un fichero o una dirección vCard: Google Contactos, iCloud, Outlook, Nextcloud, tu móvil), de un calendario de cumpleaños (ICS) o escritos a mano, con el año de nacimiento si se sabe.',
    'Geburtstage aus deinen Kontakten (eine vCard-Datei oder -Adresse: Google Kontakte, iCloud, Outlook, Nextcloud, dein Handy), aus einem Geburtstagskalender (ICS) oder von Hand eingetragen, mit Geburtsjahr, wenn bekannt.',
    '来自联系人（vCard 文件或网址：Google 通讯录、iCloud、Outlook、Nextcloud、手机导出）、生日日历（ICS）或手动输入的生日，已知出生年份时一并显示。',
    '來自聯絡人（vCard 檔案或網址：Google 聯絡人、iCloud、Outlook、Nextcloud、手機匯出）、生日行事曆（ICS）或手動輸入的生日，已知出生年份時一併顯示。',
  ),
  options: t.object({
    files: t.list(t.string({ format: 'path', risk: 'path', placeholder: '~/contacts.vcf', label: L('File', 'Fichero', 'Datei', '文件', '檔案') }), {
      max: 10,
      label: L('Contacts or calendar files', 'Ficheros de contactos o de calendario', 'Kontakt- oder Kalenderdateien', '联系人或日历文件', '聯絡人或行事曆檔案'),
      help: L(
        'A .vcf exported from Google Contacts, iCloud, Outlook or your phone, or an .ics. Read again only when it changes.',
        'Un .vcf exportado de Google Contactos, iCloud, Outlook o tu móvil, o un .ics. Se vuelve a leer solo si cambia.',
        'Eine aus Google Kontakte, iCloud, Outlook oder deinem Handy exportierte .vcf oder eine .ics. Wird nur bei Änderungen neu gelesen.',
        '从 Google 通讯录、iCloud、Outlook 或手机导出的 .vcf，或 .ics 文件。只有文件变化时才会重新读取。',
        '從 Google 聯絡人、iCloud、Outlook 或手機匯出的 .vcf，或 .ics 檔案。只有檔案變更時才會重新讀取。',
      ),
    }),
    addresses: t.list(t.string({ secret: true, format: 'url', risk: 'network', placeholder: 'https://…/contacts?export', label: L('Address', 'Dirección', 'Adresse', '网址', '網址') }), {
      max: 10,
      label: L('Contacts or calendar addresses', 'Direcciones de contactos o de calendario', 'Kontakt- oder Kalenderadressen', '联系人或日历网址', '聯絡人或行事曆網址'),
      help: L(
        'A vCard or ICS address, such as Nextcloud’s export (https://user:app-password@…/contacts?export) or a published birthday calendar. Anyone with it reads your contacts: treat it like a password.',
        'Una dirección vCard o ICS, como la exportación de Nextcloud (https://usuario:contraseña-de-aplicación@…/contacts?export) o un calendario de cumpleaños publicado. Quien la tenga lee tus contactos: trátala como una contraseña.',
        'Eine vCard- oder ICS-Adresse, etwa der Export von Nextcloud (https://benutzer:app-passwort@…/contacts?export) oder ein veröffentlichter Geburtstagskalender. Wer sie hat, liest deine Kontakte: Behandle sie wie ein Passwort.',
        'vCard 或 ICS 网址，例如 Nextcloud 的导出地址（https://用户:应用密码@…/contacts?export）或已发布的生日日历。任何人拿到它都能读取你的联系人：请像密码一样保管。',
        'vCard 或 ICS 網址，例如 Nextcloud 的匯出網址（https://使用者:應用程式密碼@…/contacts?export）或已發布的生日行事曆。任何人拿到它都能讀取你的聯絡人：請像密碼一樣保管。',
      ),
    }),
    people: t.map({
      label: L('Birthdays typed in', 'Cumpleaños escritos a mano', 'Von Hand eingetragene Geburtstage', '手动输入的生日', '手動輸入的生日'),
      keyLabel: L('Name', 'Nombre', 'Name', '姓名', '姓名'),
      valueLabel: L('Date', 'Fecha', 'Datum', '日期', '日期'),
      help: L('1985-04-12, or 04-12 without the year.', '1985-04-12, o 04-12 sin el año.', '1985-04-12 oder 04-12 ohne Jahr.', '1985-04-12，或不含年份的 04-12。', '1985-04-12，或不含年份的 04-12。'),
    }),
    showAgeFromFirstYear: t.boolean({
      default: true,
      advanced: true,
      label: L('Calendars: the first year is the year of birth', 'Calendarios: el primer año es el de nacimiento', 'Kalender: Das erste Jahr ist das Geburtsjahr', '日历：第一年即出生年份', '行事曆：第一年即出生年份'),
      help: L(
        'For yearly events that start on the day of birth, as calendars made from contacts do. Turn it off if yours started the year you typed them in.',
        'Para eventos anuales que empiezan el día del nacimiento, como los calendarios hechos a partir de contactos. Apágalo si los tuyos empiezan el año en que los apuntaste.',
        'Für jährliche Termine, die am Tag der Geburt beginnen, wie bei aus Kontakten erstellten Kalendern. Schalte es aus, wenn deine in dem Jahr beginnen, in dem du sie eingetragen hast.',
        '适用于从出生当天开始的每年重复事件，例如由联系人生成的日历。如果你的事件从录入当年开始，请关闭。',
        '適用於從出生當天開始的每年重複活動，例如由聯絡人產生的行事曆。如果你的活動從輸入當年開始，請關閉。',
      ),
    }),
  }),
  intervalMs: 6 * HOUR,
  minIntervalMs: 10 * MIN,
  timeoutMs: 30_000,
  async read(ctx): Promise<Birthday[]> {
    const o = ctx.options;
    const paths = (o.files ?? []).map((p) => String(p ?? '').trim()).filter(Boolean);
    const urls = icsUrls(o.addresses);
    const typed = typedBirthdays(o.people);
    if (!paths.length && !urls.length && !Object.keys(o.people ?? {}).length) {
      throw new PluginError(L(
        'No birthdays: add a contacts file (vCard), an address or birthdays typed in to this source',
        'Sin cumpleaños: pon en esta fuente un fichero de contactos (vCard), una dirección o cumpleaños escritos a mano',
        'Keine Geburtstage: Füge dieser Datenquelle eine Kontaktdatei (vCard), eine Adresse oder von Hand eingetragene Geburtstage hinzu',
        '没有生日：请在此数据源中添加联系人文件（vCard）、网址或手动输入的生日',
        '沒有生日：請在此資料來源中加入聯絡人檔案（vCard）、網址或手動輸入的生日',
      ));
    }
    const lists: Birthday[][] = [typed];
    let failed = 0;
    paths.forEach((p, i) => {
      try {
        lists.push(readContactsFile(p, o.showAgeFromFirstYear));
      } catch (err) {
        failed++;
        // The path is the user's, not a secret, but it may name them: its number only.
        ctx.log(`could not read ${paths.length > 1 ? `file ${i + 1} of ${paths.length}` : 'the file'}: ${(err as NodeJS.ErrnoException).code ?? (err instanceof Error ? err.message : 'unknown error')}`);
      }
    });
    if (urls.length) {
      const timeoutMs = Math.max(1000, Math.round((ctx.timeoutMs * 2) / 3));
      // Up to 32 MB, as a file; only names and dates kept on disk (what a 304 or an outage reads again).
      const texts = await fetchAll(urls, { dir: ctx.cacheDir || ctx.dataDir, timeoutMs, signal: ctx.signal, log: ctx.log, profile: (ctx as { profile?: string }).profile, accept: contactsProblem, prefix: 'contacts', what: 'contacts address', maxBytes: MAX_FILE, slim: slimContacts });
      failed += urls.length - texts.length;
      for (const text of texts) lists.push(parseBirthdays(text, { ageFromFirstYear: o.showAgeFromFirstYear }));
    }
    if (failed && failed === paths.length + urls.length && !typed.length) throw new Error(paths.length + urls.length > 1 ? 'none of the contacts could be read' : 'the contacts could not be read');
    return mergeBirthdays(lists);
  },
  demo: ({ now, locale }) => demoBirthdays(now, locale),
  ...({ profiles: true } as {}),
});

let shared: HttpClient | undefined;
/** One polite client for the plugin (tests replace it). */
export const http = { get: (): HttpClient => (shared ??= createHttp({ agent: AGENT })), set: (h: HttpClient | undefined) => void (shared = h) };

/** A year of a country's holidays as kept on disk. */
interface Kept {
  fetched: number;
  holidays: NagerHoliday[];
}

/** Nager.Date says its answers keep a week (`Cache-Control: max-age=604800`). */
export const HOLIDAYS_KEEP_MS = 7 * DAY;

const keptFile = (dir: string, country: string, year: number) => join(dir, `holidays-${country}-${year}.json`);

function readKept(file: string): Kept | undefined {
  try {
    const k = JSON.parse(readFileSync(file, 'utf8')) as Kept;
    return typeof k.fetched === 'number' && Array.isArray(k.holidays) ? k : undefined;
  } catch {
    return undefined;
  }
}

function writeKept(file: string, k: Kept): void {
  try {
    mkdirSync(join(file, '..'), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(k));
    renameSync(tmp, file);
  } catch {
    /* asked again next time */
  }
}

/** When Nager.Date may be asked again for a country and year that failed. */
const rest = new Map<string, number>();
export const resetHolidaysRest = () => rest.clear();

/**
 * A year of a country's holidays: the copy on disk while it is less than a
 * week old; otherwise asked, and the old copy kept if that fails (holidays
 * don't move in a week). Undefined when there is none at all.
 */
export async function holidaysOfYear(dir: string, country: string, year: number, now: number, signal: AbortSignal | undefined, log: (m: string) => void): Promise<NagerHoliday[] | undefined> {
  const file = keptFile(dir, country, year);
  const kept = readKept(file);
  if (kept && now - kept.fetched < HOLIDAYS_KEEP_MS) return kept.holidays;
  const key = `${country}-${year}`;
  if ((rest.get(key) ?? 0) > now) return kept?.holidays;
  try {
    const res = await http.get().text(holidaysUrl(country, year), { ...(signal ? { signal } : {}), maxBytes: 512 * 1024 });
    // 204, no body: Nager.Date has no holidays for the country.
    const holidays = res.data.trim() ? parseNager(JSON.parse(res.data)) : [];
    writeKept(file, { fetched: now, holidays });
    rest.delete(key);
    return holidays;
  } catch (err) {
    rest.set(key, err instanceof HttpError && err.retryAt ? Math.max(err.retryAt, now + MIN) : now + HOUR);
    if (err instanceof HttpError && err.status === 404 && !kept) return [];
    log(`holidays of ${country} ${year}: ${err instanceof Error ? err.message : String(err)}${kept ? '; using the copy on disk' : ''}`);
    return kept?.holidays;
  }
}

const regionName = (code: string, locale: string): string => {
  try {
    return new Intl.DisplayNames([locale, 'en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
};

export const holidays = defineSource({
  id: 'holidays',
  name: L('Public holidays', 'Festivos', 'Feiertage', '节假日', '節假日'),
  description: L(
    'Your country’s and your region’s public holidays, this year’s and the next’s, from Nager.Date (no key; free for private and non-profit use). Names in English, unless you give them your own.',
    'Los festivos de tu país y de tu región, de este año y del siguiente, de Nager.Date (sin clave; gratis para uso privado y sin ánimo de lucro). Los nombres vienen en inglés, salvo que les pongas los tuyos.',
    'Die Feiertage deines Landes und deiner Region, dieses und nächstes Jahr, von Nager.Date (kein Schlüssel; kostenlos für private und gemeinnützige Nutzung). Die Namen kommen auf Englisch, außer du gibst ihnen eigene.',
    '你所在国家和地区今年及明年的节假日，来自 Nager.Date（无需密钥；个人和非营利用途免费）。名称为英文，除非你自己命名。',
    '你所在國家和地區今年及明年的節假日，來自 Nager.Date（不需金鑰；個人和非營利用途免費）。名稱為英文，除非你自行命名。',
  ),
  options: t.object({
    country: t.string({
      placeholder: 'ES',
      choices: { source: HOLIDAYS, list: 'countries' },
      label: L('Country', 'País', 'Land', '国家/地区', '國家/地區'),
      help: L(
        'Its two-letter code (ES, DE, US…). Empty: the one of Kiosko’s language, if it names one (es-ES).',
        'Su código de dos letras (ES, DE, US…). Vacío: el del idioma de Kiosko, si lo indica (es-ES).',
        'Sein Code aus zwei Buchstaben (ES, DE, US…). Leer: das der Sprache von Kiosko, falls sie eines nennt (de-DE).',
        '两个字母的代码（CN、HK、US…）。留空：使用 Kiosko 语言中的地区（如有）。',
        '兩個字母的代碼（HK、US、JP…）。留空：使用 Kiosko 語言中的地區（如有）。',
      ),
    }),
    region: t.string({
      placeholder: 'ES-MD',
      choices: { source: HOLIDAYS, list: 'regions' },
      label: L('Region', 'Región', 'Region', '地区', '地區'),
      help: L(
        'Its ISO 3166-2 code, for the regional holidays: ES-MD (Madrid), DE-BY (Bavaria), US-CA… Empty: national ones only. Local holidays: add them in Settings → Work hours.',
        'Su código ISO 3166-2, para los festivos regionales: ES-MD (Madrid), ES-CT (Cataluña), DE-BY (Baviera)… Vacío: solo los nacionales. Los locales, añádelos en Ajustes → Jornada.',
        'Ihr ISO-3166-2-Code, für die regionalen Feiertage: DE-BY (Bayern), DE-NW (Nordrhein-Westfalen), ES-MD… Leer: nur die bundesweiten. Örtliche Feiertage: in Einstellungen → Arbeitszeit eintragen.',
        '用于地区节假日的 ISO 3166-2 代码：ES-MD（马德里）、DE-BY（巴伐利亚）、US-CA…… 留空：仅全国性节假日。地方性节假日请在“设置 → 工作时间”中添加。',
        '用於地區節假日的 ISO 3166-2 代碼：ES-MD（馬德里）、DE-BY（巴伐利亞）、US-CA…… 留空：僅全國性節假日。地方性節假日請在「設定 → 工作時間」中加入。',
      ),
    }),
    types: t.list(t.enum(HOLIDAY_TYPES, { labels: TYPE_LABELS, label: L('Kind', 'Tipo', 'Art', '类型', '類型') }), {
      default: ['Public'],
      advanced: true,
      label: L('Kinds of holiday', 'Tipos de festivo', 'Arten von Feiertagen', '节假日类型', '節假日類型'),
      help: L('Public holidays, unless you want others too.', 'Los festivos oficiales, salvo que quieras otros también.', 'Gesetzliche Feiertage, außer du willst auch andere.', '默认只有法定假日。', '預設只有國定假日。'),
    }),
    names: t.map({
      advanced: true,
      ...({ keyChoices: { source: HOLIDAYS, list: 'names' } } as {}),
      label: L('Your names for them', 'Tus nombres para ellos', 'Deine Namen dafür', '自定义名称', '自訂名稱'),
      keyLabel: L('Nager.Date’s name', 'Nombre en Nager.Date', 'Name bei Nager.Date', 'Nager.Date 名称', 'Nager.Date 名稱'),
      valueLabel: L('Yours', 'El tuyo', 'Deiner', '你的名称', '你的名稱'),
      help: L(
        'Nager.Date names them in English: give any of them a name in your language.',
        'Nager.Date los nombra en inglés: ponle a cualquiera un nombre en tu idioma.',
        'Nager.Date nennt sie auf Englisch: Gib jedem einen Namen in deiner Sprache.',
        'Nager.Date 使用英文名称：可为任意节假日设置中文名称。',
        'Nager.Date 使用英文名稱：可為任何節假日設定中文名稱。',
      ),
    }),
  }),
  intervalMs: 6 * HOUR,
  minIntervalMs: 30 * MIN,
  timeoutMs: 30_000,
  async read(ctx): Promise<HolidaysData> {
    const o = ctx.options;
    const country = (o.country.trim() || countryOfLocale(ctx.locale)).toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) {
      throw new PluginError(L(
        'No country: choose yours in this source',
        'Sin país: elige el tuyo en esta fuente',
        'Kein Land: Wähle deines in dieser Datenquelle',
        '没有国家/地区：请在此数据源中选择',
        '沒有國家/地區：請在此資料來源中選擇',
      ));
    }
    const year = Number(todayKey(ctx.now).slice(0, 4));
    const years = await Promise.all([year, year + 1].map((y) => holidaysOfYear(ctx.dataDir, country, y, ctx.now, ctx.signal, ctx.log)));
    if (!years[0]) throw new Error(`no holidays of ${country} yet: Nager.Date could not be reached`);
    const all = years.flatMap((y) => y ?? []);
    if (!all.length) {
      throw new PluginError(L(
        `Nager.Date has no holidays for ${country}`,
        `Nager.Date no tiene festivos de ${country}`,
        `Nager.Date hat keine Feiertage für ${country}`,
        `Nager.Date 没有 ${country} 的节假日`,
        `Nager.Date 沒有 ${country} 的節假日`,
      ));
    }
    const region = regionCode(country, o.region);
    return {
      country,
      region,
      holidays: holidaysFor(all, { region, types: o.types, names: o.names }),
      regions: regionsOf(all),
      names: [...new Set(all.map((h) => h.name))].sort(),
      fetched: ctx.now,
    };
  },
  demo: ({ now, locale }) => demoHolidays(now, locale),
  choices: {
    countries: (_data, { locale }) => COUNTRIES.map((value) => ({ value, label: `${regionName(value, locale)} (${value})` })).sort((a, b) => a.label.localeCompare(b.label, locale)),
    regions: (data) => (data as HolidaysData | undefined)?.regions?.map((value) => ({ value })) ?? [],
    names: (data) => (data as HolidaysData | undefined)?.names?.map((value) => ({ value })) ?? [],
  },
  // Two countries (where you live and where your family does), each its own: Kiosko 0.2.12 and later.
  ...({ profiles: true } as {}),
});
