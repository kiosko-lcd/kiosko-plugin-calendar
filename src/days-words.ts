/** The words of the birthdays and holidays (their sources and widgets), in the plugin's five languages. */
import type { Localized } from '@kiosko/sdk';
import type { HolidayType } from './holidays.ts';

/** English, Spanish, German, Simplified and Traditional Chinese. */
export const L = (en: string, es: string, de: string, zhHans: string, zhHant: string): Localized => ({ en, es, de, 'zh-Hans': zhHans, 'zh-Hant': zhHant });

/** `{name}` replaced by `vars.name`. */
export const fill = (text: string, vars: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

export const B = {
  title: L('Birthdays', 'Cumpleaños', 'Geburtstage', '生日', '生日'),
  turns: L('turns {n}', 'cumple {n}', 'wird {n}', '满 {n} 岁', '滿 {n} 歲'),
  turnsToday: L('turns {n} today', 'cumple {n} hoy', 'wird heute {n}', '今天满 {n} 岁', '今天滿 {n} 歲'),
  birthdayToday: L('birthday today', 'cumple hoy', 'hat heute Geburtstag', '今天生日', '今天生日'),
  happy: L('Happy birthday!', '¡Feliz cumpleaños!', 'Alles Gute zum Geburtstag!', '生日快乐！', '生日快樂！'),
  noneSoon: L('No birthdays in the next {n} days', 'Ningún cumpleaños en los próximos {n} días', 'Keine Geburtstage in den nächsten {n} Tagen', '未来 {n} 天没有生日', '未來 {n} 天沒有生日'),
  noContacts: L('No birthdays yet', 'Aún sin cumpleaños', 'Noch keine Geburtstage', '还没有生日', '還沒有生日'),
  noContactsHelp: L(
    'Add contacts (vCard), a birthday calendar or names and dates to the Birthdays source',
    'Pon contactos (vCard), un calendario de cumpleaños o nombres y fechas en la fuente Cumpleaños',
    'Füge der Datenquelle „Geburtstage“ Kontakte (vCard), einen Geburtstagskalender oder Namen und Daten hinzu',
    '请在“生日”数据源中添加联系人（vCard）、生日日历或姓名和日期',
    '請在「生日」資料來源中加入聯絡人（vCard）、生日行事曆或姓名和日期',
  ),
};

export const H = {
  title: L('Holidays', 'Festivos', 'Feiertage', '节假日', '節假日'),
  dayOff: L('Day off', 'Día libre', 'Freier Tag', '休息日', '休假日'),
  today: L('Today', 'Hoy', 'Heute', '今天', '今天'),
  take: L('Bridge: take {days} off, {n} days in a row', 'Puente: pide el {days} y son {n} días seguidos', 'Brückentag: {days} frei, {n} Tage am Stück', '拼假：请假 {days}，连休 {n} 天', '連假：請假 {days}，連休 {n} 天'),
  span: L('{from} to {to}', 'del {from} al {to}', '{from} bis {to}', '{from}至{to}', '{from}至{to}'),
  and: L('{a} and {b}', '{a} y {b}', '{a} und {b}', '{a}和{b}', '{a}和{b}'),
  noneSoon: L('No holidays in the next {n} days', 'Ningún festivo en los próximos {n} días', 'Keine Feiertage in den nächsten {n} Tagen', '未来 {n} 天没有节假日', '未來 {n} 天沒有節假日'),
  noCountry: L('Choose your country', 'Elige tu país', 'Wähle dein Land', '请选择你的国家/地区', '請選擇你的國家/地區'),
  noCountryHelp: L('In the Holidays source', 'En la fuente Festivos', 'In der Datenquelle „Feiertage“', '在“节假日”数据源中', '在「節假日」資料來源中'),
};

export const TYPE_LABELS: Record<HolidayType, Localized> = {
  Public: L('Public holidays', 'Festivos oficiales', 'Gesetzliche Feiertage', '法定假日', '國定假日'),
  Bank: L('Bank holidays', 'Festivos bancarios', 'Bankfeiertage', '银行假日', '銀行假日'),
  School: L('School holidays', 'Días sin clase', 'Schulfreie Tage', '学校假日', '學校假日'),
  Authorities: L('Public offices closed', 'Cierre de la Administración', 'Behörden geschlossen', '政府机关休息', '政府機關休息'),
  Optional: L('Optional holidays', 'Festivos opcionales', 'Optionale Feiertage', '可选假日', '可選假日'),
  Observance: L('Observances (not a day off)', 'Conmemoraciones (no festivas)', 'Gedenktage (kein freier Tag)', '纪念日（不放假）', '紀念日（不放假）'),
};
