// The moments inbox: tracks whose behaviour (or your ♥) suggests something happened, newest
// first. Nothing expires; an item leaves when you describe the track or put it away.

import type { Signals } from './signals';
import type { Trigger } from './types';
import type { World } from './world';

export interface InboxItem {
  /** Stable across devices and merges: built from play or event ids, never from track keys. */
  key: string;
  track: string;
  trigger: Trigger;
  at: number;
  why: string;
}

export function inbox(world: World, signals: Map<string, Signals>): InboxItem[] {
  const items: InboxItem[] = [];
  for (const t of world.tracks.values()) {
    const s = signals.get(t.key);
    const candidates: InboxItem[] = [
      ...(s?.repeats ?? []).map((r) => ({ key: `repeat:${r.playId}`, track: t.key, trigger: 'repeat' as const, at: r.at, why: 'Played three times in a week' })),
      ...(s?.returns ?? []).map((r) => ({ key: `return:${r.playId}`, track: t.key, trigger: 'return' as const, at: r.confirmed, why: `Back after ${r.awayDays} days between plays` })),
      ...t.loves.map((l) => ({ key: `love:${l.id}`, track: t.key, trigger: 'love' as const, at: l.at, why: l.from === 'nava' ? 'You marked it ♥' : 'You marked it ♥ while listening' })),
      ...t.plays.filter((p) => p.source === 'manual').map((p) => ({ key: `paste:${p.id}`, track: t.key, trigger: 'paste' as const, at: p.at, why: 'You added it' })),
    ];
    const described = Math.max(-Infinity, ...t.moments.map((m) => m.first));
    const open = candidates.filter((c) => !world.dismissed.has(c.key) && c.at > described).sort((a, b) => b.at - a.at);
    if (open[0]) items.push(open[0]);
  }
  return items.sort((a, b) => b.at - a.at);
}

/** Every open key for a track: putting it away dismisses all of them, so it doesn't come straight back. */
export function openKeys(world: World, signals: Map<string, Signals>, track: string): string[] {
  const t = world.tracks.get(track);
  if (!t) return [];
  const s = signals.get(track);
  const described = Math.max(-Infinity, ...t.moments.map((m) => m.first));
  return [
    ...(s?.repeats ?? []).filter((r) => r.at > described).map((r) => `repeat:${r.playId}`),
    ...(s?.returns ?? []).filter((r) => r.confirmed > described).map((r) => `return:${r.playId}`),
    ...t.loves.filter((l) => l.at > described).map((l) => `love:${l.id}`),
    ...t.plays.filter((p) => p.source === 'manual' && p.at > described).map((p) => `paste:${p.id}`),
  ].filter((k) => !world.dismissed.has(k));
}
