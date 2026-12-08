import { describe, expect, it } from 'vitest';
import { buildWorld } from '../../src/domain/world';
import { allSignals, DAY } from '../../src/domain/signals';
import { guidedSeeds, guidedVsWildcard, hitRates, toHear, wildcardSeed, cameFromExplore } from '../../src/domain/explore';
import type { NavaEvent, WsRecord } from '../../src/domain/types';

let n = 0;
const T0 = new Date('2026-01-05T12:00:00').getTime();
const ev = (e: Record<string, unknown>) => ({ id: `e${n++}`, v: 1, at: T0, ...e }) as unknown as NavaEvent;
const ws = (artist: string, title: string, at: number): WsRecord => ({
  id: `r${n++}`,
  t: at,
  body: { eventName: 'scrobble', data: { song: { parsed: { artist, track: title }, processed: {}, metadata: { startTimestamp: at / 1000 } } } },
});
const verdict = (title: string, thread: string, keep: boolean, at = T0) => ev({ type: 'verdict', track: { artist: 'S', title }, thread, keep, at });

describe('explore', () => {
  it('seeds from stand-outs first, then the songs that made you; mode from your own placings', () => {
    const w = buildWorld([], [
      ev({ type: 'seed', track: { artist: 'Lotfi', title: 'Dashti' } }),
      ev({ type: 'moment', moment: 'm1', track: { artist: 'Kalhor', title: 'Gallop' }, trigger: 'chosen', felt: ['awe'], pulls: [], dastgah: 'segah' }),
      ev({ type: 'moment', moment: 'm2', track: { artist: 'Shajarian', title: 'X' }, trigger: 'chosen', felt: [], pulls: [], dastgah: 'segah' }),
    ]);
    const s = guidedSeeds(w, allSignals(w, T0).byTrack, T0, ['awe']);
    expect(s.artists.map((a) => a.artist)).toEqual(['Kalhor', 'Lotfi', 'Shajarian']);
    expect(s.mode?.mode.id).toBe('segah');
  });

  it('wildcard picks from what you played', () => {
    const w = buildWorld([ws('A', 'a', T0), ws('B', 'b', T0)], []);
    expect(wildcardSeed(w, () => 0.99)?.artist).toBe('B');
    expect(wildcardSeed(buildWorld([], []), Math.random)).toBeUndefined();
  });

  it('claims guidance helps only with 10+ verdicts a side and a clear test', () => {
    const few = buildWorld([], [verdict('a', 'mode', true), verdict('b', 'wildcard', false)]);
    expect(guidedVsWildcard(hitRates(few)).verdict).toBe('too-few');
    const many = buildWorld([], [
      ...Array.from({ length: 10 }, (_, i) => verdict(`g${i}`, 'artist', true)),
      ...Array.from({ length: 10 }, (_, i) => verdict(`w${i}`, 'wildcard', i < 2)),
    ]);
    expect(guidedVsWildcard(hitRates(many)).verdict).toBe('guided-better');
  });

  it('kept suggestions wait to be heard in full until a play is captured, and count when they become yours', () => {
    const kept = verdict('New', 'mode', true, T0);
    expect(toHear(buildWorld([], [kept]))).toHaveLength(1);
    const recs = [ws('S', 'New', T0 + DAY), ws('S', 'New', T0 + 2 * DAY), ws('S', 'New', T0 + 3 * DAY)];
    const w = buildWorld(recs, [kept]);
    expect(toHear(w)).toHaveLength(0);
    expect(cameFromExplore(w, allSignals(w, T0 + 10 * DAY).byTrack).map((t) => t.title)).toEqual(['New']);
  });
});
