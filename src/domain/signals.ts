// Behaviour signals, from captured plays only. Capture has gaps (NAS unreachable, listening
// outside Safari), so every signal that rests on silence checks the silence was really observed.

import { fold } from './text';
import type { Play } from './types';
import type { Track, World } from './world';

export const DAY = 86_400_000;
export const REPEAT_PLAYS = 3;
export const REPEAT_DAYS = 7;
export const RETURN_AWAY_DAYS = 90;
export const RETURN_WITHIN_DAYS = 14;
export const LASTING_MONTHS = 3;
export const CRUSH_DAYS = 182;

export const monthOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

function monthsBetween(from: number, to: number): string[] {
  const out: string[] = [];
  const d = new Date(from);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  while (d.getTime() <= to) {
    out.push(monthOf(d.getTime()));
    d.setMonth(d.getMonth() + 1);
  }
  return out;
}

export interface Coverage {
  /** First captured play. Before it, Nava saw nothing: not silence. */
  start?: number;
  /** Captured plays per month, from the first month to now. */
  months: Map<string, number>;
  /** Months with too few plays to trust silence in. */
  gaps: Set<string>;
  median: number;
  /** True when every month touching [from, to] was captured well enough. */
  covered: (from: number, to: number) => boolean;
}

/**
 * A month is a gap when it has fewer than max(5, a fifth of the usual month's) captured plays.
 * The current month isn't judged until it's over.
 */
export function coverage(plays: Play[], now: number): Coverage {
  const captured = plays.filter((p) => p.source !== 'manual');
  if (!captured.length) return { months: new Map(), gaps: new Set(), median: 0, covered: () => false };
  const start = captured[0].at;
  const months = new Map(monthsBetween(start, now).map((m) => [m, 0]));
  for (const p of captured) months.set(monthOf(p.at), (months.get(monthOf(p.at)) ?? 0) + 1);
  const counts = [...months.values()].filter((n) => n > 0).sort((a, b) => a - b);
  const median = counts.length ? counts[Math.floor((counts.length - 1) / 2)] : 0;
  const floor = Math.max(5, 0.2 * median);
  const current = monthOf(now);
  const gaps = new Set([...months].filter(([m, n]) => m !== current && n < floor).map(([m]) => m));
  return {
    start,
    months,
    gaps,
    median,
    covered: (from, to) => from >= start && to <= now + DAY && monthsBetween(from, to).every((m) => !gaps.has(m)),
  };
}

export interface Repeat {
  /** First play of the burst. */
  start: number;
  /** When it became a repeat (the third play). */
  at: number;
  playId: string;
}

export interface Return {
  /** The play that came back. */
  at: number;
  /** When it was confirmed (the next play within the fortnight). */
  confirmed: number;
  playId: string;
  awayDays: number;
}

export interface Signals {
  repeats: Repeat[];
  returns: Return[];
  months: number;
  /** Lasting: played in 3+ different months. Crush: a repeat that didn't last, judged only on a fully captured half-year. */
  outcome?: { kind: 'lasting' | 'crush'; known: number };
  /** Was a repeat (or lasting), now silent for half a year that was captured: worth rediscovering. */
  faded: boolean;
}

const count = (ps: Play[], from: number, to: number) => ps.filter((p) => p.at >= from && p.at <= to).length;

/** Signals for one track. `mates`: plays of other tracks from the same album (whole-album listening isn't a repeat). */
export function trackSignals(t: Track, mates: Play[][], cov: Coverage, now: number): Signals {
  const ps = t.plays;
  const repeats: Repeat[] = [];
  let busyUntil = -Infinity;
  for (let i = 0; i + REPEAT_PLAYS - 1 < ps.length; i++) {
    if (ps[i].at <= busyUntil) continue;
    const third = ps[i + REPEAT_PLAYS - 1];
    const end = ps[i].at + REPEAT_DAYS * DAY;
    if (third.at > end) continue;
    const own = count(ps, ps[i].at, end);
    if (mates.some((m) => count(m, ps[i].at, end) >= own)) continue;
    repeats.push({ start: ps[i].at, at: third.at, playId: ps[i].id });
    busyUntil = end;
  }

  const returns: Return[] = [];
  for (let j = 1; j < ps.length; j++) {
    const away = ps[j].at - ps[j - 1].at;
    if (away < RETURN_AWAY_DAYS * DAY || !cov.covered(ps[j - 1].at, ps[j].at)) continue;
    const next = ps[j + 1];
    if (next && next.at - ps[j].at <= RETURN_WITHIN_DAYS * DAY) {
      returns.push({ at: ps[j].at, confirmed: next.at, playId: ps[j].id, awayDays: Math.round(away / DAY) });
    }
  }

  const monthList: string[] = [];
  for (const p of ps) if (!monthList.includes(monthOf(p.at))) monthList.push(monthOf(p.at));

  let outcome: Signals['outcome'];
  if (monthList.length >= LASTING_MONTHS) {
    const third = ps.find((p) => monthOf(p.at) === monthList[LASTING_MONTHS - 1])!;
    outcome = { kind: 'lasting', known: third.at };
  } else if (repeats[0]) {
    const judged = repeats[0].start + CRUSH_DAYS * DAY;
    if (now >= judged && cov.covered(repeats[0].start, judged)) outcome = { kind: 'crush', known: judged };
  }

  const last = ps[ps.length - 1];
  const faded = !!last && (repeats.length > 0 || outcome?.kind === 'lasting') && now - last.at >= CRUSH_DAYS * DAY && cov.covered(last.at, now);

  return { repeats, returns, months: monthList.length, outcome, faded };
}

/** Signals for every track, with album-mates worked out once. */
export function allSignals(world: World, now: number): { coverage: Coverage; byTrack: Map<string, Signals> } {
  const cov = coverage(world.plays, now);
  const albums = new Map<string, Track[]>();
  for (const t of world.tracks.values()) {
    if (!t.album) continue;
    const k = `${t.artistKey}|${fold(t.album)}`;
    albums.set(k, [...(albums.get(k) ?? []), t]);
  }
  const byTrack = new Map<string, Signals>();
  for (const t of world.tracks.values()) {
    const mates = t.album ? (albums.get(`${t.artistKey}|${fold(t.album)}`) ?? []).filter((m) => m !== t).map((m) => m.plays) : [];
    byTrack.set(t.key, trackSignals(t, mates, cov, now));
  }
  return { coverage: cov, byTrack };
}
