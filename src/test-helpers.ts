/** For the tests: the panel's own fonts. */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { themeById, type Theme, type ThemeFonts } from '@kiosko/sdk';
import { GlobalFonts } from '@napi-rs/canvas';

/**
 * The panel's own fonts: Kiosko paints with DejaVu Sans Condensed and DejaVu
 * Sans Mono (from the `dejavu-fonts-ttf` it depends on), but `renderWidget`
 * registers no font, so the other tests paint with whatever the system falls
 * back to (Arial on macOS and Windows). Registered under names of their own;
 * null where the files are not found (the plugin installed on its own).
 */
export const PANEL_FONTS: ThemeFonts | null = (() => {
  let dir = '/usr/share/fonts/truetype/dejavu';
  try {
    dir = join(dirname(createRequire(import.meta.url).resolve('dejavu-fonts-ttf/package.json')), 'ttf');
  } catch {
    /* not installed: the system's, if any */
  }
  const fonts: ThemeFonts = { sans: 'Panel Sans', sansBold: 'Panel Sans Bold', mono: 'Panel Mono', monoBold: 'Panel Mono Bold' };
  const files = ['DejaVuSansCondensed.ttf', 'DejaVuSansCondensed-Bold.ttf', 'DejaVuSansMono.ttf', 'DejaVuSansMono-Bold.ttf'];
  if (!files.every((f) => existsSync(join(dir, f)))) return null;
  Object.values(fonts).forEach((family, i) => GlobalFonts.registerFromPath(join(dir, files[i]!), family));
  return fonts;
})();

/** A theme painted with the panel's own fonts. */
export const panelTheme = (id: string): Theme => ({ ...themeById(id), fonts: PANEL_FONTS! });
