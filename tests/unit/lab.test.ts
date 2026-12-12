import { describe, expect, it } from 'vitest';
import { fisher, signTest } from '../../src/domain/stats';
import { compare, lastingVsCrush, persianVsOther, portrait, questions, type Unit } from '../../src/domain/lab';
import { buildWorld, type Track } from '../../src/domain/world';
import { allSignals, DAY } from '../../src/domain/signals';
import type { NavaEvent, WsRecord } from '../../src/domain/types';

describe('exact tests', () => {
  it('Fisher: 5 of 5 vs 0 of 5 is clear; 6 of 6 vs 3 of 6 is not', () => {
    expect(fisher(5, 0, 0, 5)).toBeCloseTo(2 / 252, 6);
    expect(fisher(6, 0, 3, 3)).toBeGreaterThan(0.05);
  });
  it('sign test: 9 vs 1 leans; 7 vs 3 does not', () => {
    expect(signTest(9, 10)).toBeLessThan(0.05);
    expect(signTest(7, 10)).toBeGreaterThan(0.05);
  });
});

const fake = (i: number) => ({ key: `t${i}`, title: `T${i}` }) as unknown as Track;
const unit = (i: number, side: 'a' | 'b', words: string[], entry: number): Unit => ({ track: fake(i), side, words: new Set(words), entry });

describe('stand-outs', () => {
  it('needs 5 tracks a side: 4 vs 30 is too few', () => {
    const units = [...Array.from({ length: 4 }, (_, i) => unit(i, 'a', ['longing'], i)), ...Array.from({ length: 30 }, (_, i) => unit(10 + i, 'b', [], i))];
    expect(compare('persian-other', { a: 'P', b: 'O' }, units).standOuts).toEqual([]);
  });

  it('is noticed when it first passes, and held up only on new tracks afterwards', () => {
    const early = [...Array.from({ length: 5 }, (_, i) => unit(i, 'a', ['longing'], i)), ...Array.from({ length: 5 }, (_, i) => unit(10 + i, 'b', [], i))];
    const once = compare('persian-other', { a: 'P', b: 'O' }, early);
    expect(once.standOuts).toHaveLength(1);
    expect(once.standOuts[0]).toMatchObject({ word: 'longing', status: 'noticed', towards: 'a' });

    const later = [...Array.from({ length: 5 }, (_, i) => unit(20 + i, 'a', i < 4 ? ['longing'] : [], 100 + i)), ...Array.from({ length: 5 }, (_, i) => unit(30 + i, 'b', i < 1 ? ['longing'] : [], 100 + i))];
    const again = compare('persian-other', { a: 'P', b: 'O' }, [...early, ...later]);
    expect(again.standOuts[0]).toMatchObject({ status: 'held-up', since: { a: 5, b: 5 } });
  });

  it('says how many comparisons it ran', () => {
    const units = [...Array.from({ length: 5 }, (_, i) => unit(i, 'a', ['x', 'y'], i)), ...Array.from({ length: 5 }, (_, i) => unit(10 + i, 'b', ['z'], i))];
    expect(compare('persian-other', { a: 'P', b: 'O' }, units).tested).toBe(3);
  });
});

let n = 0;
const T0 = new Date('2026-01-05T12:00:00').getTime();
const ev = (e: Record<string, unknown>) => ({ id: `e${n++}`, v: 1, at: T0, ...e }) as unknown as NavaEvent;
const moment = (artist: string, title: string, felt: string[], at = T0, extra: Record<string, unknown> = {}) =>
  ev({ type: 'moment', moment: `m${n++}`, track: { artist, title }, trigger: 'chosen', felt, pulls: [], at, ...extra });
const ws = (artist: string, title: string, at: number): WsRecord => ({
  id: `r${n++}`,
  t: at,
  body: { eventName: 'scrobble', data: { song: { parsed: { artist, track: title }, processed: {}, metadata: { startTimestamp: at / 1000 } } } },
});

describe('the Lab on real folds', () => {
  it('one track tagged ten times counts once', () => {
    const w = buildWorld([], Array.from({ length: 10 }, () => moment('شجریان', 'Bidad', ['longing'])));
    expect(portrait(w).rows.find((r) => r.word === 'longing')).toMatchObject({ all: 1, persian: 0 });
  });

  it('leaves out tracks first met through Explore, and says how many', () => {
    const w = buildWorld([], [ev({ type: 'verdict', track: { artist: 'X', title: 'Y' }, thread: 'mode', keep: true, at: T0 - 10 }), moment('X', 'Y', ['awe'])]);
    expect(portrait(w)).toMatchObject({ tracks: 0, explore: 1 });
  });

  it('Persian vs other uses only explicitly tagged artists', () => {
    const events = [
      ev({ type: 'artist', artist: 'شجریان', persian: true }),
      ...Array.from({ length: 5 }, (_, i) => moment('شجریان', `p${i}`, ['longing'])),
      ...Array.from({ length: 5 }, (_, i) => moment(`Other ${i}`, `o${i}`, ['joyful'])),
      ...Array.from({ length: 5 }, (_, i) => ev({ type: 'artist', artist: `Other ${i}`, persian: false })),
      moment('Unknown Latin', 'u', ['longing']),
    ];
    const c = persianVsOther(buildWorld([], events));
    expect(c.units).toHaveLength(10);
    expect(c.standOuts.map((s) => s.word).sort()).toEqual(['joyful', 'longing']);
  });

  it('a late word on a lasting-vs-crush track is hindsight', () => {
    const recs: WsRecord[] = [];
    for (let d = 0; d < 300; d++) recs.push(ws('Filler', `S${d}`, T0 + d * DAY));
    for (const d of [0, 1, 2]) recs.push(ws('A', 'Crush', T0 + d * DAY));
    const w = buildWorld(recs, [moment('A', 'Crush', ['restless'], T0 + 250 * DAY)]);
    const { comparison, hindsight } = lastingVsCrush(w, allSignals(w, T0 + 299 * DAY).byTrack);
    expect(comparison.units).toHaveLength(0);
    expect(hindsight).toEqual([expect.objectContaining({ outcome: 'crush' })]);
  });

  it('a question leans only when the sign test says so; otherwise counts', () => {
    const voice = (i: number) => ev({ type: 'moment', moment: `q${i}`, track: { artist: 'شجریان', title: `v${i}` }, trigger: 'chosen', felt: [], pulls: ['voice'] });
    const memory = (i: number) => ev({ type: 'moment', moment: `r${i}`, track: { artist: 'شجریان', title: `m${i}` }, trigger: 'chosen', felt: [], pulls: ['memory'] });
    const nineToOne = questions(buildWorld([], [ev({ type: 'artist', artist: 'شجریان', persian: true }), ...Array.from({ length: 9 }, (_, i) => voice(i)), memory(0)]))[0];
    expect(nineToOne.leaning).toMatchObject({ answer: 'the voice', a: 9, b: 1 });
    const sevenToThree = questions(buildWorld([], [ev({ type: 'artist', artist: 'شجریان', persian: true }), ...Array.from({ length: 7 }, (_, i) => voice(i)), ...Array.from({ length: 3 }, (_, i) => memory(i))]))[0];
    expect(sevenToThree.leaning).toBeUndefined();
    expect(sevenToThree.answers.find((a) => a.id === 'voice')?.total).toBe(7);
  });
});
