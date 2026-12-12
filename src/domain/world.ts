// The fold: from the two append-only streams to what Nava shows. Pure and deterministic, so
// every device computes the same thing from the same data, whatever order it arrived in.

import { parseWs } from './parse';
import { validEvent } from './validate';
import { artwork, artistKey, hasArabicScript, titleKey, urlKey } from './text';
import type { MomentEvent, NavaEvent, Play, TrackRef, Trigger, WsRecord } from './types';

export interface Moment {
  id: string;
  /** When it was last saved. */
  at: number;
  /** When it was first saved: what counts for "before the outcome was known". */
  first: number;
  track: string;
  trigger: Trigger;
  enjoyment?: MomentEvent['enjoyment'];
  resists: string[];
  felt: string[];
  sounds?: string;
  pulls: string[];
  dastgah?: string;
  note?: string;
}

export interface Love {
  id: string;
  at: number;
  track: string;
  from: 'web-scrobbler' | 'nava';
}

export interface Verdict {
  id: string;
  at: number;
  track: string;
  thread: string;
  keep: boolean;
  because?: string;
}

export interface Track extends TrackRef {
  key: string;
  artistKey: string;
  plays: Play[];
  moments: Moment[];
  loves: Love[];
  /** When it became a seed favourite. */
  seed?: number;
  admire?: 'yes' | 'no';
  verdicts: Verdict[];
  /** First met through an Explore suggestion: kept out of the Lab, counted in Explore. */
  fromExplore?: number;
  linked?: string;
  /** Every name it has been seen under (merges, spellings), most used first. */
  names: TrackRef[];
}

export interface Artist {
  key: string;
  name: string;
  /** Your answer; null/undefined: not said. */
  persian?: boolean | null;
  taggedAt?: number;
  /** Written in Arabic script: a suggestion only. */
  scriptHint: boolean;
  tracks: number;
}

export interface Experiment {
  id: string;
  at: number;
  kind: string;
  question: string;
  a?: TrackRef;
  b?: TrackRef;
  answer?: string;
  note?: string;
}

export interface World {
  tracks: Map<string, Track>;
  /** Every play, oldest first. */
  plays: Play[];
  artists: Map<string, Artist>;
  /** Any key a track was ever known by → its current key (merges change keys). */
  find: (key: string) => string | undefined;
  keyOf: (ref: TrackRef) => string;
  dismissed: Set<string>;
  experiments: Experiment[];
  notMe: Set<string>;
  /** Raw records or events Nava couldn't use: counted, never silently dropped. */
  unreadable: number;
}

const latest = <T extends { at: number; id: string }>(a: T, b: T) => (b.at > a.at || (b.at === a.at && b.id > a.id) ? b : a);

/** Newest event per key. */
function lww<T extends { at: number; id: string }>(items: T[], key: (t: T) => string): Map<string, T> {
  const out = new Map<string, T>();
  for (const item of items) {
    const k = key(item);
    const had = out.get(k);
    out.set(k, had ? latest(had, item) : item);
  }
  return out;
}

export function buildWorld(ws: WsRecord[], rawEvents: NavaEvent[]): World {
  const parsed = parseWs(ws);
  let unreadable = parsed.unreadable;

  // Events that don't carry what their type needs are counted and set aside.
  const events = rawEvents.filter(validEvent).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  unreadable += rawEvents.length - events.length;
  const of = <T extends NavaEvent['type']>(type: T) => events.filter((e): e is Extract<NavaEvent, { type: T }> => e.type === type);

  // Artists: merges first (newest per name wins), followed with a guard against cycles.
  const artistInto = new Map<string, string>();
  for (const m of lww(of('artist-merge'), (m) => artistKey(m.from)).values()) {
    if (m.into !== null && artistKey(m.into) !== artistKey(m.from)) artistInto.set(artistKey(m.from), artistKey(m.into));
  }
  const canonArtist = (name: string) => {
    let k = artistKey(name);
    const path: string[] = [];
    while (artistInto.has(k) && !path.includes(k)) {
      path.push(k);
      k = artistInto.get(k)!;
    }
    // A cycle (A→B, then B→A): every name in it settles on the same one.
    return path.includes(k) ? path.slice(path.indexOf(k)).sort()[0] : k;
  };
  const nameKey = (ref: TrackRef) => `${canonArtist(ref.artist)}|${titleKey(ref.title)}`;

  // Tracks: union-find over name keys, SoundCloud URLs and your merges.
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let root = k;
    while (parent.has(root) && parent.get(root) !== root) root = parent.get(root)!;
    // Compress the path.
    let cur = k;
    while (parent.has(cur) && parent.get(cur) !== root) {
      const next = parent.get(cur)!;
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };
  // A name key always beats a URL key as root, then the smaller one: the same on every device.
  const better = (a: string, b: string) => (a.startsWith('sc:') !== b.startsWith('sc:') ? (a.startsWith('sc:') ? b : a) : a < b ? a : b);
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    const root = better(ra, rb);
    parent.set(ra, root);
    parent.set(rb, root);
  };
  const touch = (ref: TrackRef) => {
    const k = nameKey(ref);
    if (!parent.has(k)) parent.set(k, k);
    const u = urlKey(ref.url);
    if (u) {
      if (!parent.has(u)) parent.set(u, u);
      union(k, u);
    }
    return k;
  };

  const manualPlays: Play[] = of('play').map((e) => ({ ...e.track, id: `nava:${e.id}`, at: e.heard ?? e.at, source: 'manual' }));
  const plays = [...parsed.plays, ...manualPlays].sort((a, b) => a.at - b.at);
  const refs: TrackRef[] = [...plays, ...parsed.loves.map((l) => l.track)];
  for (const e of events) {
    if ('track' in e && e.type !== 'discovery') refs.push(e.track);
    if (e.type === 'merge') refs.push(e.from, ...(e.into ? [e.into] : []));
  }
  for (const r of refs) touch(r);
  const merges = [...lww(of('merge'), (m) => nameKey(m.from)).values()];
  for (const m of merges) {
    if (m.into) union(touch(m.from), touch(m.into));
  }
  const keyOf = (ref: TrackRef) => {
    const url = urlKey(ref.url);
    return find(url && parent.has(url) ? url : nameKey(ref));
  };

  // Build tracks: display details from the variant played most (merge targets first).
  const tracks = new Map<string, Track>();
  const mergeTargets = new Set(merges.flatMap((m) => (m.into ? [nameKey(m.into)] : [])));
  const variantCount = new Map<string, Map<string, { ref: TrackRef; n: number }>>();
  const get = (ref: TrackRef): Track => {
    const key = keyOf(ref);
    let t = tracks.get(key);
    if (!t) {
      t = { key, artistKey: canonArtist(ref.artist), artist: ref.artist, title: ref.title, plays: [], moments: [], loves: [], verdicts: [], names: [] };
      tracks.set(key, t);
    }
    const nk = nameKey(ref);
    const variants = variantCount.get(key) ?? new Map();
    const v = variants.get(nk) ?? { ref, n: 0 };
    v.n++;
    variants.set(nk, v);
    variantCount.set(key, variants);
    for (const f of ['album', 'url', 'art', 'appleId', 'appleUrl'] as const) {
      if (t[f] === undefined && ref[f] !== undefined) (t as unknown as Record<string, unknown>)[f] = ref[f];
    }
    return t;
  };

  for (const p of plays) get(p).plays.push(p);
  for (const l of lww(parsed.loves, (l) => keyOf(l.track)).values()) {
    const t = get(l.track);
    if (l.loved) t.loves.push({ id: l.id, at: l.at, track: t.key, from: 'web-scrobbler' });
  }
  for (const e of of('love')) {
    const t = get(e.track);
    t.loves.push({ id: e.id, at: e.at, track: t.key, from: 'nava' });
  }

  const momentEvents = of('moment');
  const firstSaved = new Map<string, number>();
  for (const m of momentEvents) firstSaved.set(m.moment, Math.min(firstSaved.get(m.moment) ?? Infinity, m.at));
  for (const m of lww(momentEvents, (m) => m.moment).values()) {
    if (m.deleted) continue;
    const t = get(m.track);
    t.moments.push({
      id: m.moment,
      at: m.at,
      first: firstSaved.get(m.moment)!,
      track: t.key,
      trigger: m.trigger,
      enjoyment: m.enjoyment,
      resists: m.resists ?? [],
      felt: m.felt,
      sounds: typeof m.sounds === 'string' ? m.sounds : undefined,
      pulls: m.pulls,
      dastgah: typeof m.dastgah === 'string' ? m.dastgah : undefined,
      note: m.note,
    });
  }

  for (const s of lww(of('seed'), (s) => keyOf(s.track)).values()) {
    if (!s.removed) get(s.track).seed = s.at;
  }
  for (const a of lww(of('admire'), (a) => keyOf(a.track)).values()) {
    if (a.value) get(a.track).admire = a.value;
  }
  for (const v of of('verdict')) {
    const t = get(v.track);
    t.verdicts.push({ id: v.id, at: v.at, track: t.key, thread: v.thread, keep: !!v.keep, because: v.because });
  }

  for (const l of lww(of('link'), (e) => keyOf(e.track)).values()) {
    if (l.url) get(l.track).linked = l.url;
  }
  const met = new Map<string, number>();
  const own = new Map<string, number>();
  for (const e of events) {
    if (!('track' in e)) continue;
    const k = keyOf(e.track);
    const first = e.type === 'verdict' || e.type === 'discovery' ? met : own;
    if (!first.has(k)) first.set(k, e.at);
  }
  for (const t of tracks.values()) {
    t.art = artwork(t.art);
    const ranked = [...(variantCount.get(t.key)?.values() ?? [])].sort((a, b) =>
      Number(mergeTargets.has(nameKey(b.ref))) - Number(mergeTargets.has(nameKey(a.ref))) || b.n - a.n);
    t.names = ranked.map((v) => v.ref);
    const best = ranked[0];
    if (best) {
      t.artist = best.ref.artist;
      t.title = best.ref.title;
      t.artistKey = canonArtist(t.artist);
    }
    t.moments.sort((a, b) => b.at - a.at);
    t.loves.sort((a, b) => a.at - b.at);
    t.verdicts.sort((a, b) => a.at - b.at);
    const discovery = met.get(t.key);
    const known = Math.min(own.get(t.key) ?? Infinity, t.plays[0]?.at ?? Infinity, t.loves[0]?.at ?? Infinity);
    if (discovery !== undefined && discovery <= known) t.fromExplore = discovery;
  }

  // Artists: your answer (newest wins), a script hint, and how many tracks.
  const artists = new Map<string, Artist>();
  for (const t of tracks.values()) {
    const a = artists.get(t.artistKey) ?? { key: t.artistKey, name: t.artist, scriptHint: false, tracks: 0 };
    a.tracks++;
    if (hasArabicScript(t.artist)) a.scriptHint = true;
    artists.set(t.artistKey, a);
  }
  for (const r of refs) {
    const a = artists.get(canonArtist(r.artist));
    if (a && hasArabicScript(r.artist)) a.scriptHint = true;
  }
  for (const e of lww(of('artist'), (e) => canonArtist(e.artist)).values()) {
    const a = artists.get(canonArtist(e.artist));
    if (a) { a.persian = e.persian; a.taggedAt = e.at; }
  }

  const experiments: Experiment[] = [...lww(of('experiment'), (e) => e.experiment).values()]
    .filter((e) => !e.deleted)
    .map((e) => ({ id: e.experiment, at: e.at, kind: e.kind, question: e.question, a: e.a, b: e.b, answer: e.answer, note: e.note }))
    .sort((a, b) => b.at - a.at);

  return {
    tracks,
    plays,
    artists,
    find: (k) => (parent.has(k) ? find(k) : undefined),
    keyOf,
    dismissed: new Set(of('dismiss').map((d) => d.key)),
    experiments,
    notMe: new Set([...lww(of('notme'), (n) => n.finding).values()].filter((n) => !n.back).map((n) => n.finding)),
    unreadable,
  };
}

/** Persian, other, or not known: only the listener can confirm a language. */
export function language(a: Artist | undefined): 'persian' | 'other' | 'unknown' {
  if (!a) return 'unknown';
  if (a.persian === true) return 'persian';
  if (a.persian === false) return 'other';
  return 'unknown';
}

/** What an event needs to know about a track: its details, never its derived key. */
export function refOf(t: TrackRef): TrackRef {
  const ref: TrackRef = { artist: t.artist, title: t.title };
  for (const f of ['album', 'url', 'art', 'appleId', 'appleUrl'] as const) if (t[f] !== undefined) (ref as unknown as Record<string, unknown>)[f] = t[f];
  return ref;
}
