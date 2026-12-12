// Explore: suggestions seeded by what Nava has learned, and a wildcard thread seeded at random
// from what you play, so you can see whether the guidance actually helps.

import { fisher, ALPHA } from './stats';
import { modeById, type Mode } from './dastgah';
import { artistKey } from './text';
import { label } from './vocab';
import type { Signals } from './signals';
import { DAY, monthOf } from './signals';
import type { Track, World } from './world';

export type ThreadId = 'mode' | 'artist' | 'wildcard' | 'contrast';
export const GUIDED: ThreadId[] = ['mode', 'artist'];

export interface ArtistSeed {
  artist: string;
  because: string;
  track: Track;
}

export interface Seeds {
  mode?: { mode: Mode; because: string };
  artists: ArtistSeed[];
}

/**
 * Seeds, best first: tracks carrying a Lab stand-out word, then lasting tracks, recent repeats,
 * the songs that made you, then anything you described. Only tracks you found yourself.
 */
export function guidedSeeds(world: World, signals: Map<string, Signals>, now: number, standOutWords: string[] = []): Seeds {
  const own = [...world.tracks.values()].filter((t) => t.fromExplore === undefined && t.moments[0]?.enjoyment !== 'no');
  const words = (t: Track) => new Set(t.moments.flatMap((m) => [...m.felt, ...m.pulls, ...(m.dastgah ? [`mode:${m.dastgah}`] : [])]));
  const groups: { tracks: Track[]; because: (t: Track) => string }[] = [
    ...standOutWords.map((w) => ({ tracks: own.filter((t) => words(t).has(w)), because: () => `“${w.startsWith('mode:') ? (modeById(w.slice(5))?.en ?? w) : label(w)}” stands out in what you've described` })),
    { tracks: own.filter((t) => signals.get(t.key)?.outcome?.kind === 'lasting').sort((a, b) => b.plays.length - a.plays.length), because: (t) => `you keep returning to ${t.title}` },
    { tracks: own.filter((t) => signals.get(t.key)?.repeats.some((r) => now - r.at < 60 * DAY)), because: (t) => `you played ${t.title} again and again lately` },
    { tracks: own.filter((t) => t.loves.length || t.moments[0]?.enjoyment === 'yes')
        .sort((a, b) => (b.moments[0]?.at ?? b.loves.at(-1)!.at) - (a.moments[0]?.at ?? a.loves.at(-1)!.at)),
      because: (t) => t.loves.length ? 'you marked ' + t.title + ' ♥' : 'you enjoyed ' + t.title },
    { tracks: own.filter((t) => t.seed), because: (t) => `${t.title} is one of the songs that made you` },
    { tracks: own.filter((t) => t.moments.length), because: (t) => `you described ${t.title}` },
  ];
  const artists: ArtistSeed[] = [];
  const seen = new Set<string>();
  for (const g of groups) {
    for (const t of g.tracks) {
      if (seen.has(t.artistKey)) continue;
      seen.add(t.artistKey);
      artists.push({ artist: t.artist, because: g.because(t), track: t });
    }
  }

  // The mode: a stand-out mode first, else the one you placed most of your own tracks in.
  const standOutMode = standOutWords.find((w) => w.startsWith('mode:'))?.slice(5);
  const tally = new Map<string, number>();
  for (const t of own) {
    const placed = t.moments.find((m) => m.dastgah)?.dastgah;
    if (placed) tally.set(placed, (tally.get(placed) ?? 0) + 1);
  }
  const top = standOutMode ?? [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const mode = modeById(top);
  return {
    mode: mode ? { mode, because: standOutMode ? `${mode.en} stands out in what you've described` : `you placed ${tally.get(mode.id)} of your tracks in ${mode.en}` } : undefined,
    artists,
  };
}

/** The baseline: an artist picked at random from everything you played. */
export function wildcardSeed(world: World, random: () => number): ArtistSeed | undefined {
  const played = [...world.tracks.values()].filter((t) => t.plays.length && t.fromExplore === undefined && t.moments[0]?.enjoyment !== 'no');
  if (!played.length) return undefined;
  const t = played[Math.floor(random() * played.length)];
  return { artist: t.artist, because: 'picked at random from what you played: the comparison thread', track: t };
}

export interface HitRate {
  kept: number;
  total: number;
}

export function hitRates(world: World): Record<ThreadId, HitRate> {
  const out: Record<string, HitRate> = { contrast: { kept: 0, total: 0 }, mode: { kept: 0, total: 0 }, artist: { kept: 0, total: 0 }, wildcard: { kept: 0, total: 0 } };
  for (const t of world.tracks.values()) {
    for (const v of t.verdicts.slice(-1)) {
      const r = out[v.thread];
      if (!r) continue;
      r.total++;
      if (v.keep) r.kept++;
    }
  }
  return out as Record<ThreadId, HitRate>;
}

export const MIN_BASELINE = 10;

/** Does guidance beat chance? Only claimed when Fisher's test says so, with 10+ verdicts a side. */
export function guidedVsWildcard(rates: Record<ThreadId, HitRate>): { guided: HitRate; wildcard: HitRate; verdict: 'too-few' | 'unclear' | 'guided-better' | 'wildcard-better' } {
  const guided = GUIDED.reduce((acc, id) => ({ kept: acc.kept + rates[id].kept, total: acc.total + rates[id].total }), { kept: 0, total: 0 });
  const wildcard = rates.wildcard;
  if (guided.total < MIN_BASELINE || wildcard.total < MIN_BASELINE) return { guided, wildcard, verdict: 'too-few' };
  const p = fisher(guided.kept, guided.total - guided.kept, wildcard.kept, wildcard.total - wildcard.kept);
  if (p >= ALPHA) return { guided, wildcard, verdict: 'unclear' };
  return { guided, wildcard, verdict: guided.kept / guided.total > wildcard.kept / wildcard.total ? 'guided-better' : 'wildcard-better' };
}

/** Kept suggestions that went on to become yours: a repeat or a lasting track after the verdict. */
export function cameFromExplore(world: World, signals: Map<string, Signals>): Track[] {
  return [...world.tracks.values()].filter((t) => {
    const v = t.verdicts.at(-1);
    if (t.fromExplore === undefined || !v?.keep) return false;
    const s = signals.get(t.key);
    return !!s && (s.repeats.some((r) => r.start > v.at) || new Set(t.plays.filter((p) => p.at > v.at).map((p) => monthOf(p.at))).size >= 3);
  });
}

/** Kept, not yet played in full since (nothing captured after the verdict), not put away. */
export function toHear(world: World): { track: Track; verdict: Track['verdicts'][number] }[] {
  const out: { track: Track; verdict: Track['verdicts'][number] }[] = [];
  for (const t of world.tracks.values()) {
    const kept = t.verdicts.at(-1);
    if (!kept?.keep || world.dismissed.has(`tohear:${kept.id}`)) continue;
    if (t.plays.some((p) => p.at > kept.at)) continue;
    out.push({ track: t, verdict: kept });
  }
  return out.sort((a, b) => b.verdict.at - a.verdict.at);
}


// Public GB catalogue recordings, grouped by a listening question, not inferred attributes.
const paths = [
  { part: 'voice', title: 'The end of a note', ids: [1244418611, 1784725803, 1598994872], cue: 'How does each singer let a note go?' },
  { part: 'melody', title: 'A turn in the tune', ids: [1636703716, 1678928566, 255349520], cue: 'Which phrase would you hum back?' },
  { part: 'rhythm', title: 'The next beat', ids: [962380693, 1514700314, 1165023301], cue: 'Which beat do you start to anticipate?' },
  { part: 'instrument', title: 'One instrument at a time', ids: [1471581790, 1443767437, 1345967267], cue: 'Follow one instrument. What takes its place when it falls quiet?' },
  { part: 'sound', title: 'Space between notes', ids: [1578451932, 1451166669, 1790521508], cue: 'Listen to the sound that lingers after each note.' },
  { part: 'words', title: 'Beyond the words', ids: [1440714072, 713560979, 511072908], cue: 'What comes through in the delivery alone?' },
];

export function detour(world: World, index: number) {
  const tracks = [...world.tracks.values()].filter((t) => t.fromExplore === undefined && t.moments[0]?.enjoyment !== 'no')
    .sort((a, b) => (b.moments[0]?.at ?? 0) - (a.moments[0]?.at ?? 0));
  const seed = tracks.find((t) => paths.some((p) => t.moments[0]?.pulls.includes(p.part)));
  const first = paths.findIndex((p) => seed?.moments[0].pulls.includes(p.part));
  const path = paths[(Math.max(0, first) + index) % paths.length];
  const context = seed && path === paths[first] ? 'You picked out ' + label(path.part) + ' in ' + seed.title + '. ' : '';
  return { ...path, because: context + path.cue };
}

export function unfamiliar<T extends { artist: string }>(world: World, songs: T[]): T[] {
  const seen = new Set(world.artists.keys());
  return songs.filter((s) => {
    const artist = artistKey(s.artist);
    if (seen.has(artist)) return false;
    seen.add(artist);
    return true;
  });
}
