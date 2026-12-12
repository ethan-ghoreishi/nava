// Your listening life, from captured plays alone: eras, exploration, on this day, rediscover,
// and admired vs returned-to (plain counts, no interpretation).

import { monthOf, type Coverage, type Signals } from './signals';
import type { Track, World } from './world';

export interface Era {
  /** "2026 Q1" */
  label: string;
  start: number;
  plays: number;
  tracks: number;
  /** Tracks first heard this quarter. */
  fresh: number;
  /** The tracks most particular to this quarter: played a lot then, relative to ever. */
  defining: { track: Track; plays: number }[];
  /** A month in it was a capture gap: its picture is partial. */
  partial: boolean;
}

const quarterOf = (ms: number) => {
  const d = new Date(ms);
  return { key: `${d.getFullYear()} Q${Math.floor(d.getMonth() / 3) + 1}`, start: new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1).getTime() };
};

export function eras(world: World, cov: Coverage): Era[] {
  const byQuarter = new Map<string, { start: number; perTrack: Map<string, number>; plays: number }>();
  for (const p of world.plays) {
    if (p.source === 'manual') continue;
    const q = quarterOf(p.at);
    const e = byQuarter.get(q.key) ?? { start: q.start, perTrack: new Map(), plays: 0 };
    const k = world.keyOf(p);
    e.perTrack.set(k, (e.perTrack.get(k) ?? 0) + 1);
    e.plays++;
    byQuarter.set(q.key, e);
  }
  const firstHeard = new Map<string, number>();
  for (const t of world.tracks.values()) {
    const first = t.plays.find((p) => p.source !== 'manual');
    if (first) firstHeard.set(t.key, first.at);
  }
  const total = (k: string) => world.tracks.get(k)?.plays.filter((p) => p.source !== 'manual').length ?? 1;
  return [...byQuarter.entries()]
    .map(([label, e]) => {
      const end = new Date(e.start);
      end.setMonth(end.getMonth() + 3);
      const months = [0, 1, 2].map((i) => monthOf(new Date(new Date(e.start).setMonth(new Date(e.start).getMonth() + i)).getTime()));
      return {
        label,
        start: e.start,
        plays: e.plays,
        tracks: e.perTrack.size,
        fresh: [...e.perTrack.keys()].filter((k) => (firstHeard.get(k) ?? 0) >= e.start && (firstHeard.get(k) ?? 0) < end.getTime()).length,
        defining: [...e.perTrack.entries()]
          .filter(([, n]) => n >= 3)
          .map(([k, n]) => ({ k, n, score: (n * n) / total(k) }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 5)
          .flatMap(({ k, n }) => {
            const track = world.tracks.get(k);
            return track ? [{ track, plays: n }] : [];
          }),
        partial: months.some((m) => cov.gaps.has(m)),
      };
    })
    .sort((a, b) => b.start - a.start);
}

/** Tracks played on this calendar day in earlier years. */
export function onThisDay(world: World, now: number): { year: number; track: Track }[] {
  const today = new Date(now);
  const seen = new Set<string>();
  const out: { year: number; track: Track }[] = [];
  for (const p of world.plays) {
    const d = new Date(p.at);
    if (d.getFullYear() >= today.getFullYear() || d.getMonth() !== today.getMonth() || d.getDate() !== today.getDate()) continue;
    const k = world.keyOf(p);
    const id = `${d.getFullYear()}|${k}`;
    const track = world.tracks.get(k);
    if (track && !seen.has(id)) {
      seen.add(id);
      out.push({ year: d.getFullYear(), track });
    }
  }
  return out.sort((a, b) => b.year - a.year);
}

/** Faded loves: once played a lot, silent for a captured half-year. */
export function rediscover(world: World, signals: Map<string, Signals>): Track[] {
  return [...world.tracks.values()].filter((t) => signals.get(t.key)?.faded).sort((a, b) => b.plays.length - a.plays.length);
}

export interface AdmiredReturned {
  both: Track[];
  admiredOnly: Track[];
  returnedOnly: Track[];
}

/** Tracks you admire as music next to tracks you keep returning to (lasting). Counts and lists only. */
export function admiredVsReturned(world: World, signals: Map<string, Signals>): AdmiredReturned {
  const out: AdmiredReturned = { both: [], admiredOnly: [], returnedOnly: [] };
  for (const t of world.tracks.values()) {
    const admired = t.admire === 'yes';
    const returned = signals.get(t.key)?.outcome?.kind === 'lasting';
    if (admired && returned) out.both.push(t);
    else if (admired) out.admiredOnly.push(t);
    else if (returned && t.admire === 'no') out.returnedOnly.push(t);
  }
  return out;
}
