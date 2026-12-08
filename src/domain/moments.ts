// After you save a moment (never before, so the past can't lead you): what you said about this
// track before, and other tracks you described the same way.

import type { Moment, Track, World } from './world';

/** A track's words: everything you said across its moments. */
export function words(t: Track): Set<string> {
  const out = new Set<string>();
  for (const m of t.moments) {
    for (const w of [...m.felt, ...m.pulls]) out.add(w);
    if (m.sounds) out.add(`sounds:${m.sounds}`);
  }
  return out;
}

export interface Echo {
  before: Moment[];
  alike: { track: Track; shared: string[] }[];
}

export function echo(world: World, trackKey: string, momentId: string): Echo {
  const t = world.tracks.get(trackKey);
  const m = t?.moments.find((x) => x.id === momentId);
  if (!t || !m) return { before: [], alike: [] };
  const mine = [...m.felt, ...m.pulls];
  // Two shared words make "the same way"; with only one word said, one will do.
  const need = Math.min(2, mine.length);
  const alike: Echo['alike'] = [];
  if (need > 0) {
    for (const other of world.tracks.values()) {
      if (other.key === t.key || !other.moments.length) continue;
      const theirs = words(other);
      const shared = mine.filter((w) => theirs.has(w));
      if (shared.length >= need) alike.push({ track: other, shared });
    }
  }
  alike.sort((a, b) => b.shared.length - a.shared.length || (b.track.moments[0]?.at ?? 0) - (a.track.moments[0]?.at ?? 0));
  return { before: t.moments.filter((x) => x.id !== momentId), alike: alike.slice(0, 6) };
}
