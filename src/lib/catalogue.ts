// Apple's iTunes Search (keyless, about 20 calls a minute) and SoundCloud/YouTube oEmbed.
// Results are cached for a week, so browsing back and forth costs nothing.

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
  if (res.status === 403 || res.status === 429) throw new Error('Apple is asking Nava to slow down. Try again in a minute.');
  if (!res.ok) throw new Error(`The catalogue answered with an error (${res.status}).`);
  const v = await res.json();
  await db.cache.put({ k: url, t: Date.now(), v }).catch(() => {});
  return v;
}

export const storefront = () => getKv('storefront', 'gb');

export async function searchApple(term: string, limit = 25): Promise<AppleSong[]> {
  const q = new URLSearchParams({ term: term.trim(), country: await storefront(), media: 'music', entity: 'song', limit: String(limit) });
  return parseApple(await cachedJson(`https://itunes.apple.com/search?${q}`));
}

/** Songs by an Apple artist id. */
export async function artistSongs(artistId: number, limit = 50): Promise<AppleSong[]> {
  const q = new URLSearchParams({ id: String(artistId), entity: 'song', limit: String(limit), country: await storefront() });
  return parseApple(await cachedJson(`https://itunes.apple.com/lookup?${q}`));
}

export const isSoundCloud = (url: string) => /^https:\/\/(www\.|m\.|on\.)?soundcloud\.com\//i.test(url);
export const isYouTube = (url: string) => /^https:\/\/((www|m|music)\.)?youtube\.com\/|^https:\/\/youtu\.be\//i.test(url);

/** A pasted link → a best guess at the track, for you to check before adding. */
export async function lookupLink(url: string): Promise<TrackRef & { soundcloudId?: number }> {
  const clean = url.trim();
  const endpoint = isSoundCloud(clean)
    ? `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(clean)}`
    : isYouTube(clean)
      ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(clean.replace('music.youtube.com', 'www.youtube.com'))}`
      : undefined;
  if (!endpoint) throw new Error('Paste a SoundCloud or YouTube link.');
  const found = parseOembed(await cachedJson(endpoint), clean);
  if (!found) throw new Error("That link didn't lead to a track.");
  return found;
}
