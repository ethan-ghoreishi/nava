// Hand-offs: where to listen in full. Nava plays only 30-second previews itself.
import type { TrackRef } from '../domain/types';
import { cleanTitle } from '../domain/text';

const q = (t: TrackRef) => encodeURIComponent(`${t.artist} ${cleanTitle(t.title)}`);

export function soundcloud(t: TrackRef): string {
  return t.url && /^https:\/\/(www\.|m\.)?soundcloud\.com\//.test(t.url) ? t.url : `https://soundcloud.com/search/sounds?q=${q(t)}`;
}

export const youtube = (t: TrackRef) =>
  t.url && /^https:\/\/(www\.|m\.)?youtube\.com\/watch|^https:\/\/youtu\.be\//.test(t.url) ? t.url : `https://www.youtube.com/results?search_query=${q(t)}`;

export const appleMusic = (t: TrackRef, store = 'gb') => t.appleUrl ?? `https://music.apple.com/${store}/search?term=${q(t)}`;

/** Ganjoor: find the poem by the title's words. Search only: matching a song to its poem is left to you. */
export const ganjoor = (t: TrackRef) => `https://ganjoor.net/search?s=${encodeURIComponent(cleanTitle(t.title))}`;
