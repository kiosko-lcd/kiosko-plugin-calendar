/**
 * The real holidays of Catalonia (Nager.Date's answers kept as test data),
 * for the picture of the holidays card in the README. From a Kiosko clone
 * next to this repo:
 *
 *   node --conditions=source scripts/render-widgets.ts --entry ../kiosko-plugins/kiosko-plugin-calendar/src/index.ts \
 *     --widget holidays --sources ../kiosko-plugins/kiosko-plugin-calendar/scripts/docs-holidays.ts \
 *     --now 2026-12-01T09:00:00+01:00 --size 480x300 --out tmp/calendar
 */
import { readFileSync } from 'node:fs';
import { holidaysFor, parseNager, regionsOf } from '../src/holidays.ts';

const fx = (name: string) => JSON.parse(readFileSync(new URL(`../src/fixtures/${name}`, import.meta.url), 'utf8')) as unknown;
const list = [...parseNager(fx('nager-ES-2026.json')), ...parseNager(fx('nager-ES-2027.json'))];
const region = 'ES-CT';

export default ({ now }: { now: number }) => ({
  'calendar/holidays': { country: 'ES', region, holidays: holidaysFor(list, { region, types: ['Public'] }), regions: regionsOf(list), names: [], fetched: now },
});
