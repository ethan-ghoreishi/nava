import { describe, expect, it } from 'vitest';
import { buildWorld } from '../../src/domain/world';
import { echo } from '../../src/domain/moments';
import { allSignals, DAY } from '../../src/domain/signals';
import { admiredVsReturned, eras, onThisDay } from '../../src/domain/life';
import type { NavaEvent, WsRecord } from '../../src/domain/types';

let n = 0;
const T0 = new Date('2026-01-05T12:00:00').getTime();
const moment = (artist: string, title: string, felt: string[], pulls: string[], at = T0, id = `m${n++}`) =>
  ({ id: `e${n++}`, v: 1, at, type: 'moment', moment: id, track: { artist, title }, trigger: 'chosen', felt, pulls }) as NavaEvent;
const ws = (artist: string, title: string, at: number): WsRecord => ({
  id: `r${n++}`,
  t: at,
  body: { eventName: 'scrobble', data: { song: { parsed: { artist, track: title }, processed: {}, metadata: { startTimestamp: at / 1000 } } } },
});

describe('echo after saving', () => {
  it('shows what you said before and tracks described the same way', () => {
    const w = buildWorld([], [
      moment('A', 'One', ['longing'], ['voice'], T0, 'old'),
      moment('A', 'One', ['longing', 'moved'], ['voice'], T0 + 10, 'new'),
      moment('B', 'Two', ['longing'], ['voice', 'melody'], T0),
      moment('C', 'Three', ['longing'], ['rhythm'], T0),
    ]);
    const e = echo(w, w.keyOf({ artist: 'A', title: 'One' }), 'new');
    expect(e.before.map((m) => m.id)).toEqual(['old']);
    expect(e.alike.map((a) => a.track.title)).toEqual(['Two']);
    expect(e.alike[0].shared).toEqual(['longing', 'voice']);
  });
});

describe('listening life', () => {
  it('finds each quarter’s defining tracks and on-this-day plays', () => {
    const recs: WsRecord[] = [];
    for (let d = 0; d < 80; d++) recs.push(ws('Filler', `S${d}`, T0 + d * DAY));
    for (const d of [1, 2, 3, 4]) recs.push(ws('Kalhor', 'Gallop', T0 + d * DAY));
    recs.push(ws('Lotfi', 'Dashti', T0 - 365 * DAY));
    const w = buildWorld(recs, []);
    const { coverage } = allSignals(w, T0 + 80 * DAY);
    const q1 = eras(w, coverage).find((e) => e.label === '2026 Q1')!;
    expect(q1.defining[0].track.title).toBe('Gallop');
    expect(onThisDay(w, T0).map((d) => [d.year, d.track.title])).toEqual([[2025, 'Dashti']]);
  });

  it('admired vs returned-to is counts, nothing more', () => {
    const w = buildWorld([], [{ id: 'a', v: 1, at: T0, type: 'admire', track: { artist: 'A', title: 'B' }, value: 'yes' } as NavaEvent]);
    const r = admiredVsReturned(w, allSignals(w, T0).byTrack);
    expect([r.both.length, r.admiredOnly.length, r.returnedOnly.length]).toEqual([0, 1, 0]);
  });
});
