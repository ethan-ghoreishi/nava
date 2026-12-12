// Text and track identity. Pure functions: keys are recomputed on every fold, never stored,
// so these rules can improve without migrating anything.

/** Collator for display sorting across Persian and Latin names. */
export const collator = new Intl.Collator(['fa', 'en-GB'], { numeric: true, sensitivity: 'base' });

const ZWNJ = '‌';
const DIGITS: Record<string, string> = {};
'٠١٢٣٤٥٦٧٨٩'.split('').forEach((d, i) => (DIGITS[d] = String(i)));
'۰۱۲۳۴۵۶۷۸۹'.split('').forEach((d, i) => (DIGITS[d] = String(i)));

/**
 * Canonical Persian text, from Practice Compass: fold Arabic letters to Persian, digits to
 * ASCII, odd spaces to plain ones, strip optional short vowels, tidy ZWNJ, collapse whitespace.
 */
export function normalizePersian(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/[أإ]/g, 'ا')
    .replace(/[٠-٩۰-۹]/g, (d) => DIGITS[d] ?? d)
    .replace(/[  \t]/g, ' ')
    .replace(/[ً-ْٰ]/g, '')
    .replace(new RegExp(`${ZWNJ}{2,}`, 'g'), ZWNJ)
    .replace(new RegExp(`(^|\\s)${ZWNJ}`, 'g'), '$1')
    .replace(new RegExp(`${ZWNJ}(\\s|$)`, 'g'), '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Any Arabic-script letter: used to suggest (never assume) that an artist is Persian. */
export function hasArabicScript(s: string): boolean {
  return /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/.test(s);
}

// Words in brackets or after " - " that name a release, not a different performance.
// "live", "acoustic", "version" and "remix" are kept: those are different recordings.
const NOISE =
  /^(feat\.?|ft\.?|featuring|with)\s.+$|^(\d{4}\s)?(digital(ly)?\s)?remaster(ed)?(\s\d{4})?(\sversion)?$|^mono$|^stereo$|^radio edit$|^explicit$|^clean$|^official(\smusic)?(\svideo|\saudio)?$|^(official\s)?(lyric|lyrics)(\svideo)?$|^audio$|^hd$|^hq$|^4k$|^visuali[sz]er$/i;

/** A title without release noise: "Bidad (Remastered 2011) [feat. X]" → "Bidad". */
export function cleanTitle(title: string): string {
  let t = title.trim();
  t = t.replace(/\s*[([]([^()[\]]*)[)\]]/g, (whole, inner: string) => (NOISE.test(inner.trim()) ? '' : whole));
  t = t.replace(/\s+[-–—]\s+([^-–—]+)$/, (whole, tail: string) => (NOISE.test(tail.trim()) ? '' : whole));
  t = t.replace(/\s+(feat\.?|ft\.?|featuring)\s.+$/i, '');
  return t.trim() || title.trim();
}

/** Folded for comparison: Persian-normalised, lower case, accents and punctuation gone. */
export function fold(s: string): string {
  return normalizePersian(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(new RegExp(ZWNJ, 'g'), '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function artistKey(artist: string): string {
  return fold(artist.replace(/\s+(feat\.?|ft\.?|featuring)\s.+$/i, ''));
}

export function titleKey(title: string): string {
  return fold(cleanTitle(title));
}

export function trackKey(artist: string, title: string): string {
  return `${artistKey(artist)}|${titleKey(title)}`;
}

/**
 * A SoundCloud track URL is a strong identity: same URL, same recording, whatever the title.
 * YouTube URLs aren't used this way: one video can carry a whole mix.
 */
export function urlKey(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    if (!/^(www\.|m\.)?soundcloud\.com$/i.test(u.hostname)) return undefined;
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length !== 2 || ['discover', 'search', 'you', 'stream', 'charts', 'upload'].includes(parts[0])) return undefined;
    return `sc:${parts[0].toLowerCase()}/${parts[1].toLowerCase()}`;
  } catch {
    return undefined;
  }
}

/** Only http(s) URLs are kept from outside data. */
export function safeUrl(url: unknown): string | undefined {
  if (typeof url !== 'string' || url.length > 2000) return undefined;
  try {
    const u = new URL(url);
    return !u.username && !u.password && (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/** A short, trimmed string from outside data, or undefined. */
export function str(value: unknown, max = 300): string | undefined {
  if (typeof value !== 'string') return undefined;
  const s = value.replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : undefined;
}

/**
 * Wrap each line in Unicode isolates (FSI…PDI) so Persian and Latin text mixed in one line
 * (e.g. in a copied prompt) can't reorder each other. From Practice Compass.
 */
export function isolate(value: string): string {
  return value
    .split('\n')
    .map((line) => (line === '' ? line : `⁨${line}⁩`))
    .join('\n');
}

/** Load only provider images, including in development where there is no CSP. */
export function artwork(value: unknown) {
  const url = safeUrl(value);
  return url && /^https:\/\/(?:[\w-]+\.sndcdn\.com|i\.ytimg\.com|i\.scdn\.co)\//i.test(url) ? url : undefined;
}

export const validTime = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 8_640_000_000_000_000;
