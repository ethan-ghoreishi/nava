// Parsers for outside data. Everything here is untrusted: Web Scrobbler's webhook body is its
// internal song format (may change), so every field is checked and anything unreadable counted.

import { safeUrl, str } from './text';
import type { Play, TrackRef, WsRecord } from './types';

export interface WsLove {
  id: string;
  at: number;
  track: TrackRef;
  loved: boolean;
}

export interface NowPlaying {
  track: TrackRef;
  state: 'playing' | 'paused';
  /** When the track started, ms. */
  started: number;
  /** When the receiver heard this, ms. */
  t: number;
  duration?: number;
  source: string;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);

/** One Web Scrobbler song → what Nava keeps. Edited values (`processed`) win over parsed ones, as in Web Scrobbler. */
export function readSong(song: unknown): (TrackRef & { started?: number; duration?: number; source: string }) | undefined {
  const s = obj(song);
  const parsed = obj(s.parsed);
  const processed = obj(s.processed);
  const metadata = obj(s.metadata);
  const artist = str(processed.artist) ?? str(parsed.artist);
  const title = str(processed.track) ?? str(parsed.track);
  if (!artist || !title) return undefined;
  const start = num(metadata.startTimestamp);
  return {
    artist,
    title,
    album: str(processed.album) ?? str(parsed.album),
    url: safeUrl(parsed.originUrl),
    art: safeUrl(parsed.trackArt) ?? safeUrl(metadata.trackArtUrl),
    // startTimestamp is in seconds.
    started: start ? Math.round(start * 1000) : undefined,
    duration: num(parsed.duration) ?? num(processed.duration),
    source: str(metadata.label, 60) ?? str(obj(s.connector).label, 60) ?? 'Web Scrobbler',
  };
}

/** A play id from its content, so the same scrobble arriving twice counts once. */
export function playId(started: number, artist: string, title: string): string {
  return `${started}:${artist.toLowerCase()}|${title.toLowerCase()}`;
}

export interface ParsedWs {
  plays: Play[];
  loves: WsLove[];
  /** Records Nava couldn't read (shown in capture health, never silently dropped). */
  unreadable: number;
}

/** Plays and ♥ from the receiver's ws log. */
export function parseWs(records: WsRecord[]): ParsedWs {
  const plays = new Map<string, Play>();
  const loves: WsLove[] = [];
  let unreadable = 0;
  for (const r of records) {
    const body = obj(r.body);
    const data = obj(body.data);
    const sent = num(body.time) ?? r.t;
    if (body.eventName === 'scrobble') {
      const songs = Array.isArray(data.songs) && data.songs.length ? data.songs : [data.song];
      for (const song of songs) {
        const s = readSong(song);
        if (!s) {
          unreadable++;
          continue;
        }
        const at = s.started ?? sent;
        const { started: _started, ...rest } = s;
        const id = playId(at, s.artist, s.title);
        if (!plays.has(id)) plays.set(id, { ...rest, id, at });
      }
    } else if (body.eventName === 'loved') {
      const s = readSong(data.song);
      if (!s) {
        unreadable++;
        continue;
      }
      const { started: _s, duration: _d, source: _src, ...track } = s;
      loves.push({ id: `ws:${r.id}`, at: sent, track, loved: data.isLoved !== false });
    } else {
      unreadable++;
    }
  }
  return { plays: [...plays.values()].sort((a, b) => a.at - b.at), loves, unreadable };
}

/** The receiver's latest now-playing line → what's playing, if it's still plausibly playing. */
export function parseNow(line: unknown, now = Date.now()): NowPlaying | undefined {
  const l = obj(line);
  const body = obj(l.b);
  const t = num(l.t);
  const s = readSong(obj(body.data).song);
  if (!s || !t) return undefined;
  const state = body.eventName === 'paused' ? 'paused' : body.eventName === 'nowplaying' || body.eventName === 'resumedplaying' ? 'playing' : undefined;
  if (!state) return undefined;
  const started = s.started ?? t;
  // Stale after the track's length (or 15 minutes), plus a little slack; paused ones after an hour.
  const limit = state === 'paused' ? 60 * 60_000 : (s.duration ? s.duration * 1000 : 15 * 60_000) + 5 * 60_000;
  if (now - Math.max(t, started) > limit) return undefined;
  const { started: _s, duration, source, ...track } = s;
  return { track, state, started, t, duration, source };
}

/** An Apple catalogue song, as Nava keeps it. */
export interface AppleSong extends TrackRef {
  appleId: number;
  artistId?: number;
  released?: string;
  genre?: string;
}

/** iTunes Search / Lookup results → songs with previews. Anything without an id, artist or title is skipped. */
export function parseApple(json: unknown): AppleSong[] {
  const results = obj(json).results;
  if (!Array.isArray(results)) return [];
  const out: AppleSong[] = [];
  for (const raw of results) {
    const r = obj(raw);
    if (r.wrapperType !== 'track' || r.kind !== 'song') continue;
    const appleId = num(r.trackId);
    const artist = str(r.artistName);
    const title = str(r.trackName);
    if (!appleId || !artist || !title) continue;
    const art = safeUrl(r.artworkUrl100);
    out.push({
      appleId,
      artist,
      title,
      album: str(r.collectionName),
      art: art?.replace(/\/100x100bb\./, '/300x300bb.'),
      preview: safeUrl(r.previewUrl),
      appleUrl: safeUrl(r.trackViewUrl),
      artistId: num(r.artistId),
      released: str(r.releaseDate, 30)?.slice(0, 4),
      genre: str(r.primaryGenreName, 60),
    });
  }
  return out;
}

/** "Artist - Title" (or "Artist – Title"), as uploads are usually named. */
function splitDash(title: string): { artist: string; title: string } | undefined {
  const m = title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : undefined;
}

/**
 * A pasted SoundCloud or YouTube link, via oEmbed → a best guess at artist and title, for you to
 * check. SoundCloud also gives its track id (for the station link).
 */
export function parseOembed(json: unknown, url: string): (TrackRef & { soundcloudId?: number }) | undefined {
  const o = obj(json);
  const author = str(o.author_name)?.replace(/\s*-\s*Topic$/, '').replace(/VEVO$/, '').trim();
  let title = str(o.title);
  if (!title) return undefined;
  if (author && title.endsWith(` by ${author}`)) title = title.slice(0, -` by ${author}`.length).trim();
  const split = splitDash(title);
  const html = typeof o.html === 'string' ? o.html : '';
  const scId = html.match(/api\.soundcloud\.com%2Ftracks%2F(\d+)/)?.[1];
  return {
    artist: split?.artist ?? author ?? 'Unknown',
    title: split?.title ?? title,
    url: safeUrl(url),
    art: safeUrl(o.thumbnail_url),
    soundcloudId: scId ? Number(scId) : undefined,
  };
}
