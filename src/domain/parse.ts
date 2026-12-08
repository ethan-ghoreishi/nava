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
