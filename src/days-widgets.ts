/**
 * The birthdays and holidays cards:
 *
 *   - `calendar/birthdays`: the next birthdays, today's big and in green,
 *     with the age each one turns. Out of the rotation while there are none
 *     in the days it looks ahead.
 *   - `calendar/holidays`: the next holiday big, with the next bridge (the
 *     working day that, taken off, makes a long stretch of days off), and
 *     the ones after it. Bridges follow the user's working week and days off
 *     (Settings → Work hours), which also join the list as days off.
 */
import { defineWidget, drawEmpty, listOptions, t, type RenderContext } from '@kiosko/sdk';
import { shownName, upcomingBirthdays, type Birthday, type Upcoming } from './birthdays.ts';
import { addDays, daysBetween, todayKey } from './dates.ts';
import { demoBirthdays, demoHolidays, type HolidaysData } from './days-demo.ts';
import { drawDays, longDate, relativeDay, shortDate, whenOf, type Hero, type Row } from './days-draw.ts';
import { BIRTHDAYS, HOLIDAYS } from './days-source.ts';
import { B, fill, H, L } from './days-words.ts';
import { drawMessage, type Painter } from './draw.ts';
import { bridgesOf, upcomingHolidays, withOwnDaysOff, type Bridge, type Holiday } from './holidays.ts';

const MIN = 60_000;

const painter = (g: Painter['g'], ctx: RenderContext<unknown, unknown>): Painter => ({ g, kit: ctx.kit, theme: ctx.theme, t: ctx.t, fmt: ctx.fmt, locale: ctx.locale, now: ctx.now });

const birthdaysOf = (sources: Record<string, unknown>): Birthday[] | undefined => {
  const v = sources[BIRTHDAYS];
  return Array.isArray(v) ? (v as Birthday[]) : undefined;
};

/** The birthdays of the next days, worked out once per tile and minute. */
const upcomingMemo = new Map<string, { list: unknown; value: Upcoming[] }>();
function upcomingOf(list: Birthday[], now: number, days: number): Upcoming[] {
  const key = `${Math.floor(now / MIN)}|${days}`;
  const hit = upcomingMemo.get(key);
  if (hit && hit.list === list) return hit.value;
  const value = upcomingBirthdays(list, now, days);
  if (upcomingMemo.size > 8) upcomingMemo.clear();
  upcomingMemo.set(key, { list, value });
  return value;
}

export const birthdaysWidget = defineWidget({
  id: 'birthdays',
  name: B.title,
  description: L(
    'The next birthdays and the age each one turns, from your contacts or a birthday calendar: today’s big and in green. Out of the rotation while there are none coming.',
    'Los próximos cumpleaños y los años que cumple cada uno, de tus contactos o de un calendario de cumpleaños: los de hoy en grande y en verde. Fuera de la rotación mientras no haya ninguno cerca.',
    'Die nächsten Geburtstage und das Alter, das jeder wird, aus deinen Kontakten oder einem Geburtstagskalender: die von heute groß und in Grün. Aus der Rotation, solange keiner ansteht.',
    '即将到来的生日和每人将满的岁数，来自联系人或生日日历：今天的生日以绿色大字显示。近期没有生日时不参与轮播。',
    '即將到來的生日和每人將滿的歲數，來自聯絡人或生日行事曆：今天的生日以綠色大字顯示。近期沒有生日時不參與輪播。',
  ),
  icon: 'cake',
  category: 'time',
  tags: ['birthday', 'cumpleaños', 'geburtstag', 'contacts', 'vcard', 'family', 'familia'],
  size: { min: { w: 160, h: 90 }, preferred: { w: 400, h: 260 } },
  sources: [BIRTHDAYS],
  options: t.object({
    days: t.integer({
      default: 30,
      min: 1,
      max: 366,
      label: L('Days ahead', 'Días por delante', 'Tage im Voraus', '往后天数', '往後天數'),
      help: L('Birthdays further away are not shown; with none in these days, the card passes its turn.', 'Los cumpleaños más lejanos no salen; si no hay ninguno en estos días, la tarjeta pasa su turno.', 'Weiter entfernte Geburtstage werden nicht gezeigt; gibt es in diesen Tagen keinen, setzt die Karte aus.', '更远的生日不显示；这些天内没有生日时，卡片会跳过轮播。', '更遠的生日不顯示；這些天內沒有生日時，卡片會略過輪播。'),
    }),
    showAge: t.boolean({ default: true, label: L('Show the age', 'Mostrar la edad', 'Alter anzeigen', '显示岁数', '顯示歲數'), help: L('When the year of birth is known.', 'Cuando se sabe el año de nacimiento.', 'Wenn das Geburtsjahr bekannt ist.', '已知出生年份时。', '已知出生年份時。') }),
    showSurnames: t.boolean({ default: true, label: L('Show surnames', 'Mostrar los apellidos', 'Nachnamen anzeigen', '显示姓氏', '顯示姓氏'), help: L('Off: first names only, for a screen others see.', 'Apagado: solo el nombre de pila, para una pantalla que ven otros.', 'Aus: nur Vornamen, für einen Bildschirm, den andere sehen.', '关闭：只显示名字，适合别人也能看到的屏幕。', '關閉：只顯示名字，適合別人也看得到的螢幕。') }),
    ...listOptions(),
  }),
  redraw: { everyMs: 15 * MIN },
  render(g, ctx) {
    const p = painter(g, ctx);
    const list = birthdaysOf(ctx.sources);
    if (!list) return drawMessage(p, ctx.box, ctx.t(B.noContacts), ctx.t(B.noContactsHelp));
    const o = ctx.options;
    const up = upcomingOf(list, ctx.now, o.days);
    if (!up.length) return drawEmpty(g, ctx, fill(ctx.t(B.noneSoon), { n: o.days }));
    const age = (u: Upcoming, today: boolean) => (o.showAge && u.age !== undefined ? fill(ctx.t(today ? B.turnsToday : B.turns), { n: u.age }) : today ? ctx.t(B.birthdayToday) : undefined);
    const first = up[0]!;
    const today = first.inDays === 0;
    const sub = age(first, today);
    const hero: Hero = {
      kicker: today ? `${relativeDay(0, ctx.locale)} · ${longDate(first.date, ctx.locale)}` : `${relativeDay(first.inDays, ctx.locale)} · ${shortDate(first.date, ctx.locale)}`,
      title: shownName(first.b, !o.showSurnames),
      ...(sub ? { sub } : {}),
      ...(today ? { note: ctx.t(B.happy) } : {}),
      tone: today ? 'today' : first.inDays <= 7 ? 'soon' : 'plain',
    };
    const rows: Row[] = up.slice(1).map((u) => {
      const side = o.showAge && u.age !== undefined ? fill(ctx.t(B.turns), { n: u.age }) : undefined;
      return { when: whenOf(u.inDays, u.date, ctx.locale), whenShort: u.inDays <= 1 ? whenOf(u.inDays, u.date, ctx.locale) : shortDate(u.date, ctx.locale, false), dated: u.inDays >= 7, title: shownName(u.b, !o.showSurnames), ...(side ? { side, sideShort: String(u.age) } : {}), tone: u.inDays === 0 ? 'today' : u.inDays <= 7 ? 'soon' : 'plain' };
    });
    drawDays(p, ctx.box, hero, rows, o);
  },
  empty: ({ sources, now, options }) => {
    const list = birthdaysOf(sources);
    return !!list && !upcomingOf(list, now, options.days).length;
  },
  hideWhenEmpty: true,
  // Nothing today: the panel may sleep.
  idle: ({ sources, now, options }) => !upcomingOf(birthdaysOf(sources) ?? [], now, options.days).some((u) => u.inDays === 0),
  demo: ({ now, locale }) => ({ sources: { [BIRTHDAYS]: demoBirthdays(now, locale) } }),
});

const holidaysOf = (sources: Record<string, unknown>): HolidaysData | undefined => {
  const v = sources[HOLIDAYS] as HolidaysData | undefined;
  return v && Array.isArray(v.holidays) ? v : undefined;
};

interface Ahead {
  today: string;
  list: Holiday[];
  bridge?: Bridge;
}

/** The holidays and the next bridge from today, worked out once per tile and minute. */
const aheadMemo = new Map<string, { data: unknown; value: Ahead }>();
function aheadOf(data: HolidaysData, now: number, workday: RenderContext<unknown, unknown>['workday'], o: { days: number; showBridges: boolean; bridgeDays: number; showOwn: boolean }): Ahead {
  const key = `${Math.floor(now / MIN)}|${JSON.stringify(o)}|${JSON.stringify(workday)}`;
  const hit = aheadMemo.get(key);
  if (hit && hit.data === data) return hit.value;
  const today = todayKey(now);
  const all = o.showOwn ? withOwnDaysOff(data.holidays, workday?.holidays ?? []) : data.holidays;
  const bridge = o.showBridges && workday ? bridgesOf(all, workday, today, addDays(today, o.days), o.bridgeDays)[0] : undefined;
  const value: Ahead = { today, list: upcomingHolidays(all, today, o.days), ...(bridge ? { bridge } : {}) };
  if (aheadMemo.size > 8) aheadMemo.clear();
  aheadMemo.set(key, { data, value });
  return value;
}

const nameOf = (h: Holiday, t: (x: typeof H.dayOff) => string) => (h.names.length ? h.names.join(' · ') : t(H.dayOff));

export const holidaysWidget = defineWidget({
  id: 'holidays',
  name: H.title,
  description: L(
    'The next public holiday of your country and region, how long until it, the next bridge (the working day that, taken off, makes a long weekend) and the holidays after it. From Nager.Date.',
    'El próximo festivo de tu país y tu región, cuánto falta, el próximo puente (el día laborable que, si lo pides, hace un fin de semana largo) y los festivos siguientes. De Nager.Date.',
    'Der nächste Feiertag deines Landes und deiner Region, wie lange es noch dauert, der nächste Brückentag (der Arbeitstag, der freigenommen ein langes Wochenende ergibt) und die Feiertage danach. Von Nager.Date.',
    '你所在国家和地区的下一个节假日、距今还有多久、下一个拼假机会（请一天假就能连休的工作日），以及之后的节假日。数据来自 Nager.Date。',
    '你所在國家和地區的下一個節假日、距今還有多久、下一個連假機會（請一天假就能連休的工作日），以及之後的節假日。資料來自 Nager.Date。',
  ),
  icon: 'calendar-heart',
  category: 'time',
  tags: ['holiday', 'festivo', 'feiertag', 'bridge', 'puente', 'brückentag', 'long weekend', 'nager'],
  size: { min: { w: 160, h: 90 }, preferred: { w: 400, h: 260 } },
  sources: [HOLIDAYS],
  options: t.object({
    days: t.integer({
      default: 120,
      min: 7,
      max: 365,
      label: L('Days ahead', 'Días por delante', 'Tage im Voraus', '往后天数', '往後天數'),
      help: L('With no holiday in these days, the card passes its turn.', 'Si no hay festivos en estos días, la tarjeta pasa su turno.', 'Gibt es in diesen Tagen keinen Feiertag, setzt die Karte aus.', '这些天内没有节假日时，卡片会跳过轮播。', '這些天內沒有節假日時，卡片會略過輪播。'),
    }),
    showBridges: t.boolean({
      default: true,
      label: L('Show the next bridge', 'Mostrar el próximo puente', 'Nächsten Brückentag zeigen', '显示下一个拼假机会', '顯示下一個連假機會'),
      help: L('By your working days in Settings → Work hours.', 'Según tus días laborables de Ajustes → Jornada.', 'Nach deinen Arbeitstagen in Einstellungen → Arbeitszeit.', '依据“设置 → 工作时间”中的工作日。', '依據「設定 → 工作時間」中的工作日。'),
    }),
    bridgeDays: t.integer({
      default: 1,
      min: 1,
      max: 2,
      advanced: true,
      label: L('Days to take, at most', 'Días que pedir, como mucho', 'Höchstens freizunehmende Tage', '最多请假天数', '最多請假天數'),
      help: L('1: a bridge; 2: also two working days between holidays and the weekend.', '1: un puente; 2: también dos días laborables entre festivos y el fin de semana.', '1: ein Brückentag; 2: auch zwei Arbeitstage zwischen Feiertagen und Wochenende.', '1：请一天；2：也包括节假日与周末之间的两个工作日。', '1：請一天；2：也包括節假日與週末之間的兩個工作日。'),
    }),
    showOwn: t.boolean({
      default: true,
      label: L('Include your days off', 'Incluir tus días libres', 'Deine freien Tage einbeziehen', '包含你的休息日', '包含你的休假日'),
      help: L('Those in Settings → Work hours (local holidays, say).', 'Los de Ajustes → Jornada (los festivos locales, por ejemplo).', 'Die aus Einstellungen → Arbeitszeit (etwa örtliche Feiertage).', '即“设置 → 工作时间”中的日期（例如地方节假日）。', '即「設定 → 工作時間」中的日期（例如地方節假日）。'),
    }),
    ...listOptions(),
  }),
  redraw: { everyMs: 15 * MIN },
  render(g, ctx) {
    const p = painter(g, ctx);
    const data = holidaysOf(ctx.sources);
    if (!data) return drawMessage(p, ctx.box, ctx.t(H.noCountry), ctx.t(H.noCountryHelp));
    const o = ctx.options;
    const { today, list, bridge } = aheadOf(data, ctx.now, ctx.workday, o);
    if (!list.length) return drawEmpty(g, ctx, fill(ctx.t(H.noneSoon), { n: o.days }));
    const first = list[0]!;
    const inDays = daysBetween(today, first.date);
    const take = bridge?.take.map((d) => shortDate(d, ctx.locale)) ?? [];
    const takeText = take.length > 1 ? fill(ctx.t(H.and), { a: take[0]!, b: take[1]! }) : take[0];
    const hero: Hero = {
      kicker: relativeDay(inDays, ctx.locale),
      title: nameOf(first, ctx.t),
      sub: longDate(first.date, ctx.locale),
      ...(bridge && takeText ? { note: fill(ctx.t(H.take), { days: takeText, n: bridge.length }) } : {}),
      tone: inDays === 0 ? 'today' : inDays <= 7 ? 'soon' : 'plain',
    };
    const rows: Row[] = list.slice(1).map((h) => {
      const d = daysBetween(today, h.date);
      return { when: whenOf(d, h.date, ctx.locale), whenShort: shortDate(h.date, ctx.locale, false), dated: d >= 7, title: nameOf(h, ctx.t), tone: d <= 7 ? 'soon' : 'plain' };
    });
    drawDays(p, ctx.box, hero, rows, o);
  },
  empty: ({ sources, now, options, workday }) => {
    const data = holidaysOf(sources);
    return !!data && !aheadOf(data, now, workday, options).list.length;
  },
  hideWhenEmpty: true,
  // Unless a holiday or a bridge is today or tomorrow, the panel may sleep.
  idle: ({ sources, now, options, workday }) => {
    const data = holidaysOf(sources);
    if (!data) return true;
    const a = aheadOf(data, now, workday, options);
    const soon = addDays(a.today, 1);
    return !(a.list[0] && a.list[0].date <= soon) && !(a.bridge && a.bridge.take[0]! <= soon);
  },
  demo: ({ now, locale }) => ({ sources: { [HOLIDAYS]: demoHolidays(now, locale) } }),
});
