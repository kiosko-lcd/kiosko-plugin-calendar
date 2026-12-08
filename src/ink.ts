/**
 * How far a text's ink goes past where the kit puts it. The kit fits a text
 * by its advance, but some glyphs paint past it (a "j", a "T" or an "A"
 * before its start in some fonts, a bold "t" after its width), and on a
 * card's edge that would be cut off.
 */
import type { Graphics, RenderContext } from '@kiosko/sdk';

type Kit = RenderContext<unknown, unknown>['kit'];
export type TextOpts = Parameters<Kit['drawTracked']>[4];

/**
 * How far a text's ink goes past where the kit puts it, in whole pixels: its
 * first letter before its start and its last one past its width. Measured
 * with the font that paints it, as each system paints with its own, and
 * rounded up.
 */
export function overhang(g: Graphics, kit: Kit, text: string, o: TextOpts): { left: number; right: number } {
  const chars = [...text];
  if (!chars.length) return { left: 0, right: 0 };
  const small = o.smallCaps === true && !kit.hasCjk(text);
  const measure = (ch: string) => {
    const lower = small && ch !== ch.toUpperCase() && ch === ch.toLowerCase();
    g.font = `${lower ? o.size * (o.capRatio ?? 0.76) : o.size}px "${o.family}"`;
    return g.measureText(small ? ch.toUpperCase() : ch);
  };
  g.save();
  const first = measure(chars[0]!);
  const last = measure(chars.at(-1)!);
  g.restore();
  return { left: Math.max(0, Math.ceil(first.actualBoundingBoxLeft)), right: Math.max(0, Math.ceil(last.actualBoundingBoxRight - last.width)) };
}
