/**
 * Painting the birthdays and the holidays: the first one big (the hero: who
 * or what, and when) and the next ones as rows, from a 160×90 corner (the
 * hero alone) and a narrow column (hero on top, rows below) to a 1920×462
 * strip (hero on the left, rows in columns on the right).
 */
import { drawMore, hanScript, listLayout, type Box } from '@kiosko/sdk';
import { localMidnight } from './dates.ts';
import type { Painter } from './draw.ts';
import { overhang, type TextOpts } from './ink.ts';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export type Tone = 'today' | 'soon' | 'plain';

export interface Hero {
  /** Small, above: when ("Today · Monday 8"). */
  kicker: string;
  /** Big: who or what. */
  title: string;
  /** Below: the age, the bridge… */
  sub?: string;
  /** A second line below, in the semaphore colour (a bridge). */
  note?: string;
  tone: Tone;
}

export interface Row {
  /** "Tomorrow", "in 5 days", "Sat 12". */
  when: string;
  /** Shorter, for narrow columns: "12 Dec". */
  whenShort?: string;
  /** `when` is a date (not "Tomorrow" nor a weekday): it goes short with the other dates. */
  dated?: boolean;
  title: string;
  /** On the right, dim: "turns 40". */
  side?: string;
  /** Shorter, when `side` takes too much of the row: "40". */
  sideShort?: string;
  tone: Tone;
}

/** "Today", "tomorrow", "in 5 days" in the language of the screen (CLDR's own words). */
export function relativeDay(days: number, locale: string): string {
  try {
    const s = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day');
    return s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);
  } catch {
    return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
  }
}

const formats = new Map<string, Intl.DateTimeFormat>();
function format(locale: string, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(o)}`;
  let f = formats.get(key);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(locale, o);
    } catch {
      f = new Intl.DateTimeFormat('en', o);
    }
    formats.set(key, f);
  }
  return f;
}

/** A day by its date, short: "Sat 12 Dec" (`sáb, 12 dic`), "12月12日周六". */
export function shortDate(key: string, locale: string, withWeekday = true): string {
  const ms = localMidnight(key);
  if (hanScript(locale)) return format(locale, { month: 'numeric', day: 'numeric', ...(withWeekday ? { weekday: 'short' } : {}) }).format(ms);
  return format(locale, { day: 'numeric', month: 'short', ...(withWeekday ? { weekday: 'short' } : {}) }).format(ms);
}

/** A day by its date, long: "Thursday 24 December". */
export function longDate(key: string, locale: string): string {
  return format(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(localMidnight(key));
}

/** When a day is, for a row: today, tomorrow and the next days by name, later ones by date. */
export function whenOf(days: number, key: string, locale: string): string {
  if (days <= 1) return relativeDay(days, locale);
  if (days < 7) return format(locale, { weekday: 'long' }).format(localMidnight(key)).replace(/^./, (c) => c.toLocaleUpperCase(locale));
  return shortDate(key, locale);
}

/** Pixels kept between the card's left edge and its texts. */
const INSET = 2;
const inset = (b: Box): Box => ({ ...b, x: b.x + INSET, w: b.w - INSET });

/**
 * Where a text starts from the card's left edge: the inset, or further in
 * when its first letter hangs left of where it starts by as much (a "j" in
 * Arial or in a serif font), with a pixel to spare: each system paints with
 * its own font and hinting.
 */
const leadOf = (p: Painter, text: string, o: TextOpts) => Math.max(INSET, overhang(p.g, p.kit, text, o).left + 1);

/** How much narrower than the inset box a text must be for its ink to stay in the card: what it hangs past the inset on the left and past its width on the right. */
function spare(p: Painter, text: string, o: TextOpts): number {
  const ink = overhang(p.g, p.kit, text, o);
  return Math.max(INSET, ink.left + 1) - INSET + ink.right;
}

/** A text from the card's left edge `x`, cut by its ink to the card's width `w`. */
function drawLeft(p: Painter, text: string, x: number, y: number, w: number, o: TextOpts): void {
  const ink = (t: string) => ({ left: leadOf(p, t, o), right: overhang(p.g, p.kit, t, o).right });
  const whole = ink(text);
  const shown = p.kit.truncate(p.g, text, Math.max(0, w - whole.left - whole.right), o);
  p.kit.drawTracked(p.g, shown, x + (shown === text ? whole : ink(shown)).left, y, o);
}

const toneColor = (p: Painter, tone: Tone) => (tone === 'today' ? p.theme.colors.ok : tone === 'soon' ? p.theme.colors.info : p.theme.colors.inkDim);

/** The hero in its box: kicker, title as big as fits (two lines at most), sub and note. */
export function drawHero(p: Painter, outer: Box, h: Hero): void {
  const { g, kit, theme } = p;
  // A little in from the left (more for a letter that hangs left of where it starts).
  const box = inset(outer);
  const c = theme.colors;
  const f = theme.fonts;
  // Chinese characters stand taller than Latin letters of the same size: more room between lines.
  const k = hanScript(p.locale) ? 1.3 : 1;
  const unit = clamp(Math.min(box.h / 5.2, box.w / 9), 9, 40);
  const kickerO = { size: Math.round(clamp(unit * 0.62, 9, 26)), family: f.sansBold, color: toneColor(p, h.tone), smallCaps: true, tracking: Math.max(0.5, unit * 0.04) };
  // A long kicker ("Today · Tuesday, December 8") a little smaller rather than cut, down to three quarters.
  kickerO.size = Math.max(Math.round(kickerO.size * 0.75), Math.min(kickerO.size, kit.fitSize(g, h.kicker, box.w - spare(p, h.kicker, kickerO), kickerO, 9)));
  const subO = { size: Math.round(clamp(unit * 0.7, 9, 30)), family: f.sans, color: c.inkDim };
  const noteO = { ...subO, color: c.warn };
  const kickerH = kickerO.size * 1.5 * k;
  const subH = subO.size * 1.35 * k;
  // The lines below, as many as leave the title room (the note goes first, then the sub).
  const extra = ([[h.sub, subO], [h.note, noteO]] as const).filter(([text]) => !!text).map(([text, o]) => ({ o, lines: [text!] }));
  while (extra.length && box.h - kickerH - extra.length * subH < subO.size * 1.5 * k) extra.pop();
  // A note too long for its line takes two, when the title keeps a fair size.
  const note = extra.find((e) => e.o === noteO);
  if (note && kit.measureTracked(g, note.lines[0]!, noteO) > box.w && box.h - kickerH - (extra.length + 1) * subH >= subO.size * 2.5 * k) {
    const two = kit.wrapLines(g, note.lines[0]!, box.w, 2, noteO);
    if (two.length === 2) note.lines = two;
  }
  const below = extra.reduce((n, e) => n + e.lines.length, 0) * subH;
  const titleMax = Math.max(10, Math.min((box.h - kickerH - below) / (1.08 * k), unit * 2.6, 150));
  const titleO = { size: Math.round(titleMax), family: f.sansBold, color: h.tone === 'today' ? c.ok : c.ink };
  // One line if it fits at a fair size; else two, smaller, as big as they fit whole and broken between words.
  let titleLines = [h.title];
  const one = kit.fitSize(g, h.title, box.w - spare(p, h.title, titleO), titleO, 9);
  titleO.size = Math.min(titleO.size, one);
  if (one < titleMax * 0.6 && box.h >= kickerH + below + titleMax * 1.2 * k) {
    const joiner = hanScript(p.locale) ? '' : ' ';
    for (let size = Math.round(titleMax * 0.62); size > one; size = Math.floor(size * 0.92)) {
      const two = kit.wrapLines(g, h.title, box.w, 2, { ...titleO, size });
      // wrapLines cuts the last line with an ellipsis when the text needs more, and a long word in two: neither.
      if (kickerH + below + 2 * size * 1.08 * k > box.h) continue;
      if (two.length === 2 && two.join(joiner) === h.title && two.every((l) => kit.measureTracked(g, l, { ...titleO, size }) <= box.w - spare(p, l, { ...titleO, size }))) {
        titleO.size = size;
        titleLines = two;
        break;
      }
    }
  }
  const titleLead = titleO.size * 1.08 * k;
  const block = kickerH + titleLines.length * titleLead + below;
  let y = box.y + Math.max(0, (box.h - block) / 2);
  drawLeft(p, h.kicker, outer.x, y + kickerO.size * k, outer.w, kickerO);
  y += kickerH;
  for (const line of titleLines) {
    drawLeft(p, line, outer.x, y + titleO.size * 0.88 * k, outer.w, titleO);
    y += titleLead;
  }
  for (const { o, lines } of extra)
    for (const line of lines) {
      drawLeft(p, line, outer.x, y + o.size * 1.05 * k, outer.w, o);
      y += subH;
    }
}

/** The rows, as many as fit (or as asked), the rest counted in "+N more". */
export function drawRows(p: Painter, outer: Box, rows: readonly Row[], o: { rows: number; center?: boolean }): void {
  if (!rows.length || outer.h < 14 || outer.w < 60) return;
  const area = inset(outer);
  const { g, kit, theme } = p;
  const c = theme.colors;
  const f = theme.fonts;
  const plan = listLayout(area, rows.length, o, { sizes: { 'one-line': { min: 22, max: clamp(area.w / 7, 22, 52) } }, minRows: 3 });
  // Beside a hero, the few rows there are stand in the middle of the strip rather than at its top.
  const used = Math.min(rows.length, plan.shown) * plan.rowH + (plan.more && rows.length > plan.shown ? plan.more.h : 0);
  const box = o.center ? { ...area, y: area.y + Math.max(0, (area.h - used) / 2) } : area;
  const R = Math.max(9, Math.min(plan.rowH / 1.5, box.w / 12));
  const whenO = { size: Math.round(R * 0.85), family: f.sans, color: c.inkDim };
  const titleO = { size: Math.round(R), family: f.sans, color: c.ink };
  const sideO = { size: Math.round(R * 0.85), family: f.sans, color: c.inkDim, align: 'right' as const };
  const shown = rows.slice(0, plan.shown);
  // The "when" column as wide as its widest, never more than a third of the row.
  const limit = box.w / 3;
  // One form for the dates of the column: all short as soon as one long one doesn't fit.
  const long = (r: Row) => kit.measureTracked(g, r.when, whenO) <= limit;
  const short = shown.some((r) => r.dated && r.whenShort && !long(r));
  const whenOf = (r: Row) => (r.whenShort && ((short && r.dated) || !long(r)) ? r.whenShort : r.when);
  const whenW = Math.min(limit, Math.max(...shown.map((r) => kit.measureTracked(g, whenOf(r), whenO))));
  // The column a little further in when one of its first letters hangs left of where it starts.
  const left = box.x - INSET + Math.max(...shown.map((r) => leadOf(p, whenOf(r), whenO)));
  shown.forEach((r, i) => {
    const top = box.y + i * plan.rowH;
    const base = top + plan.rowH / 2 + R * 0.36;
    kit.drawTracked(g, kit.truncate(g, whenOf(r), whenW, whenO), left, base, { ...whenO, color: r.tone === 'plain' ? c.inkDim : toneColor(p, r.tone) });
    const x = left + whenW + R * 0.7;
    let right = box.x + box.w;
    // The side text, or its short form, while it leaves the title most of the row.
    const side = [r.side, r.sideShort].find((t) => t && kit.measureTracked(g, t, sideO) <= (box.w - whenW) * 0.35);
    if (side) {
      // Its last letter's ink inside the card.
      const past = overhang(g, kit, side, sideO).right;
      kit.drawTracked(g, side, right - past, base, sideO);
      right -= past + kit.measureTracked(g, side, sideO) + R * 0.6;
    }
    // On the card's edge (no side text), cut by its ink.
    const room = right - x - (side ? 0 : overhang(g, kit, r.title, titleO).right);
    if (room > R) kit.drawTracked(g, kit.truncate(g, r.title, room, titleO), x, base, { ...titleO, color: r.tone === 'today' ? c.ok : c.ink });
  });
  const hidden = rows.length - shown.length;
  if (hidden > 0 && plan.more) drawMore(g, p, { hidden, more: { ...plan.more, y: box.y + shown.length * plan.rowH } });
}

/**
 * The hero and the rows in the box: the hero alone in a small one; on the
 * left of a wide strip, the rows in columns beside it; on top otherwise,
 * the rows below while there is room for two.
 */
export function drawDays(p: Painter, box: Box, hero: Hero, rows: readonly Row[], o: { rows: number }): void {
  // Thin strips (a 1920×120 bar) still take the rows beside the hero.
  const small = box.w < 140 || (box.h < 110 && box.w < box.h * 3);
  if (small || !rows.length) return drawHero(p, box, hero);
  const gap = Math.round(clamp(box.w * 0.03, 8, 32));
  if (box.w >= box.h * 2.2 && box.w >= 460) {
    const heroW = Math.round(clamp(box.w * 0.38, 200, 640));
    drawHero(p, { ...box, w: heroW }, hero);
    const area = { x: box.x + heroW + gap, y: box.y, w: box.w - heroW - gap, h: box.h };
    // One column while the rows fit in it (some 52 px each); more, of at least 280 px, when they don't.
    const fits = Math.max(1, Math.floor(area.h / 52));
    const cols = Math.max(1, Math.min(Math.floor((area.w + gap) / (280 + gap)), Math.ceil(rows.length / fits)));
    const colW = (area.w - gap * (cols - 1)) / cols;
    const per = Math.ceil(rows.length / cols);
    for (let i = 0; i < cols; i++) {
      const part = rows.slice(i * per, (i + 1) * per);
      if (part.length) drawRows(p, { x: area.x + i * (colW + gap), y: area.y, w: colW, h: area.h }, part, { rows: o.rows ? Math.ceil(o.rows / cols) : 0, center: cols === 1 });
    }
    return;
  }
  const heroH = Math.round(clamp(box.h * 0.48, 80, Math.max(110, box.w * 0.75)));
  const rest = box.h - heroH - gap;
  if (rest < 2 * 17) return drawHero(p, box, hero);
  drawHero(p, { ...box, h: heroH }, hero);
  p.g.fillStyle = p.theme.colors.surfaceEdge;
  p.g.fillRect(box.x, Math.round(box.y + heroH + gap / 2), box.w, 1);
  drawRows(p, { ...box, y: box.y + heroH + gap, h: rest }, rows, o);
}
