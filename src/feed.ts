/**
 * Downloading the feeds, with a copy of each on disk to survive a network
 * outage (and a restart while offline).
 *
 * A published calendar address is a bearer secret: whoever has it reads the
 * whole agenda. So it never reaches the disk or the log in clear: cache files
 * are named after a hash of it, and messages say "calendar 2 of 3".
 *
 * Each source profile (Kiosko 0.2.12 on: «Work», «Personal») keeps its own
 * copies and its own warnings: the default profile's files are named as
 * they always were, another profile's carry its id.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The address answers, but with something that isn't a calendar. */
export class NotAnIcsFeed extends Error {}

/** The server said no (expired link, unpublished calendar…). */
class HttpError extends Error {}

export interface FeedOptions {
  /** Folder for the local copies (the plugin's `cacheDir`, in RAM). */
  dir: string;
  timeoutMs: number;
  signal?: AbortSignal;
  /** The source profile being read (`ctx.profile`); undefined for the default one. */
  profile?: string | undefined;
  /**
   * What the answer must be, as an error message when it isn't (default: an
   * iCalendar feed). Its copies are named after `prefix` (default `feed`).
   */
  accept?: (body: string) => string | null;
  prefix?: string;
  /** Past this size the answer is not read (the copy on disk stays in use, and the reason is said). Default: no limit. */
  maxBytes?: number;
  /** What of an accepted answer to keep and give (default: all of it): the copy on disk is this. */
  slim?: (body: string) => string;
}

/** The answer is bigger than the source reads. */
class TooBig extends Error {}

/** The body of an answer, up to `max` bytes: past that it stops reading and throws (a declared size past it, before reading). */
export async function limitedText(res: Response, max: number): Promise<string> {
  const tooBig = () => new TooBig(`the answer is larger than ${max >= 1024 * 1024 ? `${Math.round(max / 1024 / 1024)} MB` : `${Math.ceil(max / 1024)} KB`}`);
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel().catch(() => undefined);
    throw tooBig();
  }
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      throw tooBig();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, size).toString('utf8');
}

/** The ICS check: a feed, or why the answer is not one. */
export function icsProblem(body: string): string | null {
  if (body.includes('BEGIN:VCALENDAR')) return null;
  // Pasting the web interface link instead of the feed is the natural
  // mistake, and Google answers it with its page and a happy 200.
  return /^\s*<(!doctype|html)/i.test(body)
    ? 'the address returns a web page, not a calendar: use the ICS (iCal) address, usually ending in .ics'
    : 'the answer is not an iCalendar feed (no BEGIN:VCALENDAR)';
}

/**
 * The request for an address: one with a user and password in it
 * (`https://me:app-password@cloud.example/…?export`, as Nextcloud's
 * exports need) goes without them, as Basic authentication, which is the
 * only way `fetch` takes them.
 */
export function requestOf(url: string): { url: string; headers: Record<string, string> } {
  try {
    const u = new URL(url);
    if (!u.username && !u.password) return { url, headers: {} };
    const auth = Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString('base64');
    u.username = '';
    u.password = '';
    return { url: u.toString(), headers: { Authorization: `Basic ${auth}` } };
  } catch {
    return { url, headers: {} };
  }
}

/**
 * Where the local copy of a feed lives. Named after the URL (hashed), not a
 * counter: adding or removing calendars doesn't shuffle the files nor leave a
 * feed reading another one's copy. A profile other than the default one has
 * its own (`feed-<profile>-<hash>`), so profiles never share a copy or an ETag.
 */
export function cacheFiles(dir: string, url: string, profile?: string, prefix = 'feed'): { ics: string; etag: string; key: string } {
  const hash = createHash('sha256').update(url).digest('hex').slice(0, 16);
  const key = profile ? `${profile.replace(/[^a-z0-9_-]/gi, '_')}-${hash}` : hash;
  return { ics: join(dir, `${prefix}-${key}.ics`), etag: join(dir, `${prefix}-${key}.etag`), key: prefix === 'feed' ? key : `${prefix}-${key}` };
}

function readIfExists(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

/** Why a download failed, in words that can't contain the address. */
function reason(err: unknown): string {
  if (err instanceof NotAnIcsFeed || err instanceof HttpError || err instanceof TooBig) return err.message;
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) return 'no answer in time';
  const code = (err as { cause?: { code?: unknown } } | undefined)?.cause?.code;
  return typeof code === 'string' ? `unreachable (${code})` : 'unreachable';
}

export interface FeedResult {
  ics: string;
  /** Read from the disk because the download failed. */
  cached: boolean;
  /** Why the download failed, when `cached`. */
  error?: string;
}

/**
 * Downloads a feed if it changed (Outlook's are ~350 KB, so `ETag` saves
 * bringing it whole every few minutes) and keeps it on disk.
 *
 * Offline, or with the server failing, it falls back to the last good copy:
 * today's meetings were already in it. A wrong address (a web page instead
 * of the feed) is not an outage, though: hiding it behind the old copy would
 * hide it forever, so it throws, as does any failure with nothing on disk.
 */
export async function fetchIcs(url: string, o: FeedOptions): Promise<FeedResult> {
  const files = cacheFiles(o.dir, url, o.profile, o.prefix);
  const cached = readIfExists(files.ics);
  const etag = readIfExists(files.etag);
  const timeout = AbortSignal.timeout(o.timeoutMs);
  try {
    const req = requestOf(url);
    const res = await fetch(req.url, {
      headers: { ...req.headers, ...(etag && cached ? { 'If-None-Match': etag.trim() } : {}) },
      signal: o.signal ? AbortSignal.any([o.signal, timeout]) : timeout,
    });
    if (res.status === 304 && cached) return { ics: cached, cached: false };
    if (!res.ok) throw new HttpError(`HTTP ${res.status}`);
    const whole = o.maxBytes === undefined ? await res.text() : await limitedText(res, o.maxBytes);
    const problem = (o.accept ?? icsProblem)(whole);
    if (problem) throw new NotAnIcsFeed(problem);
    const body = o.slim ? o.slim(whole) : whole;
    try {
      mkdirSync(o.dir, { recursive: true });
      writeFileSync(files.ics, body, { encoding: 'utf8', mode: 0o600 });
      const newEtag = res.headers.get('etag');
      if (newEtag) writeFileSync(files.etag, newEtag, { encoding: 'utf8', mode: 0o600 });
    } catch {
      /* no copy this time; the meetings are still good */
    }
    return { ics: body, cached: false };
  } catch (err) {
    if (err instanceof NotAnIcsFeed || !cached) throw new Error(reason(err));
    return { ics: cached, cached: true, error: reason(err) };
  }
}

/** Which feeds were already reported broken, by hashed key (the profile's own): one warning per breakage, not one every five minutes. */
const warned = new Set<string>();

/**
 * Downloads every feed at once. `allSettled` and not `all` on purpose: with
 * several calendars, one being down can't take the others' meetings away.
 * Returns the feeds that could be read (fresh or from disk).
 */
export async function fetchAll(urls: readonly string[], o: FeedOptions & { log?: (msg: string) => void; what?: string }): Promise<string[]> {
  const settled = await Promise.allSettled(urls.map((u) => fetchIcs(u, o)));
  const out: string[] = [];
  const what = o.what ?? 'calendar';
  settled.forEach((r, i) => {
    const { key } = cacheFiles(o.dir, urls[i]!, o.profile, o.prefix);
    const label = urls.length > 1 ? `${what} ${i + 1} of ${urls.length}` : `the ${what}`;
    const problem = r.status === 'rejected' ? `could not read ${label}: ${r.reason instanceof Error ? r.reason.message : 'unknown error'}` : r.value.cached ? `${label} is unreachable (${r.value.error}); using the copy on disk` : null;
    if (r.status === 'fulfilled') out.push(r.value.ics);
    if (!problem) {
      warned.delete(key);
      return;
    }
    if (!warned.has(key)) {
      warned.add(key);
      o.log?.(problem);
    }
  });
  return out;
}
