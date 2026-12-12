// Apple's iTunes Search (keyless, about 20 calls a minute) and track oEmbed metadata.
// Results are cached for a week, so browsing back and forth costs nothing.

import { sourceLink } from './links';
import { db, getKv } from './db';
import { parseApple, parseOembed, type AppleSong } from '../domain/parse';
import type { TrackRef } from '../domain/types';

const WEEK = 7 * 86_400_000;

async function cachedJson(url: string): Promise<unknown> {
  const hit = await db.cache.get(url);
  if (hit && Date.now() - hit.t < WEEK) return hit.v;
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Error("Couldn't reach the catalogue. Are you online?");
  }
  if (url.startsWith('https://itunes.apple.com/') && (res.status === 403 || res.status === 429)) throw new Error('Apple is asking Nava to slow down. Try again in a minute.');
  if (!res.ok) throw new Error(`The catalogue answered with an error (${res.status}).`);
  const v = await res.json();
  await db.cache.put({ k: url, t: Date.now(), v }).catch(() => {});
  return v;
}

export const storefront = () => getKv('storefront', 'gb');

export async function searchApple(term: string, limit = 25): Promise<AppleSong[]> {
  // media=music redirects iPhone Safari to musics:// instead of returning JSON.
  const q = new URLSearchParams({ term: term.trim(), country: await storefront(), entity: 'song', limit: String(limit) });
  return parseApple(await cachedJson(`https://itunes.apple.com/search?${q}`));
}

export async function recordings(ids: number[]): Promise<AppleSong[]> {
  const q = new URLSearchParams({ id: ids.join(','), country: await storefront() });
  return parseApple(await cachedJson('https://itunes.apple.com/lookup?' + q)).filter((s) => ids.includes(s.appleId));
}

/** Songs by an Apple artist id. */
export async function artistSongs(artistId: number, limit = 50): Promise<AppleSong[]> {
  const q = new URLSearchParams({ id: String(artistId), entity: 'song', limit: String(limit), country: await storefront() });
  return parseApple(await cachedJson(`https://itunes.apple.com/lookup?${q}`));
}

export async function lookupLink(url: string): Promise<TrackRef> {
  const source = sourceLink(url);
  if (!source) throw new Error('Use a public SoundCloud track, YouTube video or Spotify track link. For a short share link, open it and copy the full address.');
  const base = source.provider === 'SoundCloud' ? 'https://soundcloud.com' : source.provider === 'Spotify' ? 'https://open.spotify.com' : 'https://www.youtube.com';
  const json = await cachedJson(base + '/oembed?format=json&url=' + encodeURIComponent(source.link));
  const found = parseOembed(json, source.link);
  if (!found) throw new Error('No track details found. Enter the artist and title.');
  return found;
}
