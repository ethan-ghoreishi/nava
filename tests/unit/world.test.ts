import { describe, expect, it } from 'vitest';
import { buildWorld, language } from '../../src/domain/world';
import { allSignals, coverage, DAY, trackSignals } from '../../src/domain/signals';
import { inbox } from '../../src/domain/inbox';
import type { NavaEvent, Play, TrackRef, WsRecord } from '../../src/domain/types';

const T0 = new Date('2026-01-05T12:00:00').getTime();
let n = 0;
const ev = <E extends NavaEvent>(e: Omit<E, 'id' | 'v' | 'at'> & { at?: number; id?: string }): E => ({ id: `e${n++}`, v: 1, at: T0, ...e }) as unknown as E;

/** A Web Scrobbler scrobble record. */
function ws(artist: string, title: string, at: number, extra: Record<string, unknown> = {}): WsRecord {
  return {
    id: `r${n++}`,
    t: at,
    body: { eventName: 'scrobble', data: { song: { parsed: { artist, track: title, ...extra }, processed: {}, metadata: { startTimestamp: at / 1000, label: 'SoundCloud' } } } },
  };
}

/** Steady background listening so months aren't capture gaps. */
function background(from: number, days: number, perDay = 1): WsRecord[] {
  const out: WsRecord[] = [];
  for (let d = 0; d < days; d++) for (let i = 0; i < perDay; i++) out.push(ws('Filler', `Song ${d}-${i}`, from + d * DAY + i * 3600_000));
  return out;
}

describe('track identity', () => {
  it('merges spellings, SoundCloud URLs and your merges; undoing a merge splits again', () => {
    const url = 'https://soundcloud.com/u/bidad';
    const records = [ws('Shajarian', 'Bidad', T0, { originUrl: url }), ws('shajarian', 'Bidad (Remastered)', T0 + 1000), ws('uploader123', 'bidad live 1985', T0 + 2000, { originUrl: url })];
    const w = buildWorld(records, []);
    expect(w.tracks.size).toBe(1);
    expect([...w.tracks.values()][0].plays).toHaveLength(3);

    const a: TrackRef = { artist: 'محمدرضا شجریان', title: 'بیداد' };
    const b: TrackRef = { artist: 'Shajarian', title: 'Bidad' };
    const merged = buildWorld(records, [ev({ type: 'play', track: a }), ev({ type: 'merge', from: a, into: b, at: T0 + 10 })]);
    expect(merged.tracks.size).toBe(1);
    expect(merged.find(merged.keyOf(a))).toBe(merged.keyOf(b));

    const undone = buildWorld(records, [ev({ type: 'play', track: a }), ev({ type: 'merge', from: a, into: b, at: T0 + 10 }), ev({ type: 'merge', from: a, into: null, at: T0 + 20 })]);
    expect(undone.tracks.size).toBe(2);
  });

  it('merges artists, without looping on a cycle', () => {
    const w = buildWorld([ws('Shajarian', 'Bidad', T0), ws('شجریان', 'Bidad', T0 + 1)], [
      ev({ type: 'artist-merge', from: 'شجریان', into: 'Shajarian', at: T0 + 2 }),
      ev({ type: 'artist-merge', from: 'Shajarian', into: 'شجریان', at: T0 + 3 }),
    ]);
    expect(w.tracks.size).toBe(1);
  });

  it('keeps the newest edit of a moment, and drops a deleted one', () => {
    const track = { artist: 'Lotfi', title: 'Dashti' };
    const w = buildWorld([], [
      ev({ type: 'moment', moment: 'm1', track, trigger: 'love', felt: ['longing'], pulls: [], at: T0 }),
      ev({ type: 'moment', moment: 'm1', track, trigger: 'love', felt: ['moved'], pulls: ['voice'], at: T0 + 5 }),
      ev({ type: 'moment', moment: 'm2', track, trigger: 'love', felt: ['sad'], pulls: [], at: T0 + 1 }),
      ev({ type: 'moment', moment: 'm2', track, trigger: 'love', felt: ['sad'], pulls: [], at: T0 + 6, deleted: true }),
    ]);
    const t = [...w.tracks.values()][0];
    expect(t.moments).toHaveLength(1);
    expect(t.moments[0]).toMatchObject({ felt: ['moved'], pulls: ['voice'], first: T0 });
  });

  it('marks tracks first met through Explore, not ones played before', () => {
    const met = { artist: 'Kamkar', title: 'New one' };
    const known = { artist: 'Lotfi', title: 'Old one' };
    const w = buildWorld([ws('Lotfi', 'Old one', T0 - DAY)], [
      ev({ type: 'verdict', track: met, thread: 'mode', keep: true }),
      ev({ type: 'verdict', track: known, thread: 'mode', keep: true }),
    ]);
    expect(w.tracks.get(w.keyOf(met))!.fromExplore).toBeTruthy();
    expect(w.tracks.get(w.keyOf(known))!.fromExplore).toBeUndefined();
  });

  it('counts unusable events and records instead of dropping them silently', () => {
    const w = buildWorld([{ id: 'x', t: 1, body: 'junk' }], [ev({ type: 'moment', moment: 'm' } as never), { id: 'z', v: 1, at: 1, type: 'from-the-future' } as never]);
    expect(w.unreadable).toBe(3);
  });

  it('suggests Persian from Arabic script only; Latin names stay unknown until you say', () => {
    const w = buildWorld([ws('شجریان', 'x', T0), ws('Shahram Nazeri', 'y', T0)], [ev({ type: 'artist', artist: 'Shahram Nazeri', persian: true })]);
    const langs = [...w.artists.values()].map((a) => [a.name, language(a)]);
    expect(langs).toEqual(expect.arrayContaining([['شجریان', 'persian'], ['Shahram Nazeri', 'persian']]));
    expect(language(buildWorld([ws('Nick Drake', 'z', T0)], []).artists.values().next().value)).toBe('unknown');
  });
});

describe('signals', () => {
  it('three plays in a week is a repeat; a whole album played three times is not', () => {
    const recs = [...background(T0, 60)];
    for (const d of [0, 2, 4]) {
      recs.push(ws('Kayhan Kalhor', 'Silent City', T0 + d * DAY, { album: 'Silent City' }));
      for (const tr of ['Gallop', 'Silent City', 'Ascending Bird']) recs.push(ws('Kayhan Kalhor', tr, T0 + 30 * DAY + d * DAY + 60_000 * tr.length, { album: 'Silent City' }));
    }
    const w = buildWorld(recs, []);
    const { byTrack } = allSignals(w, T0 + 60 * DAY);
    const sig = (title: string) => byTrack.get(w.keyOf({ artist: 'Kayhan Kalhor', title }))!;
    expect(sig('Silent City').repeats).toHaveLength(1); // the first week only
    expect(sig('Gallop').repeats).toHaveLength(0);
  });

  it('a return across a capture gap is not counted', () => {
    const track = (at: number) => ws('Lotfi', 'Dashti', at);
    const steady = [...background(T0, 400), track(T0), track(T0 + 150 * DAY), track(T0 + 151 * DAY)];
    const w1 = buildWorld(steady, []);
    const s1 = trackSignals(w1.tracks.get(w1.keyOf({ artist: 'Lotfi', title: 'Dashti' }))!, [], coverage(w1.plays, T0 + 200 * DAY), T0 + 200 * DAY);
    expect(s1.returns).toHaveLength(1);
    expect(s1.returns[0].awayDays).toBe(150);

    // The same, but Nava heard nothing for two months in between.
    const gappy = steady.filter((r) => r.t < T0 + 40 * DAY || r.t > T0 + 100 * DAY || !String((r.body as { data: { song: { parsed: { artist: string } } } }).data.song.parsed.artist).startsWith('Filler'));
    const w2 = buildWorld(gappy, []);
    const s2 = trackSignals(w2.tracks.get(w2.keyOf({ artist: 'Lotfi', title: 'Dashti' }))!, [], coverage(w2.plays, T0 + 200 * DAY), T0 + 200 * DAY);
    expect(s2.returns).toHaveLength(0);
  });

  it('lasting after three months; crush only once a captured half-year has passed', () => {
    const recs = [...background(T0, 400)];
    for (const d of [0, 1, 2]) recs.push(ws('A', 'Crush', T0 + d * DAY));
    for (const d of [0, 1, 2, 40, 80]) recs.push(ws('B', 'Lasting', T0 + d * DAY));
    const w = buildWorld(recs, []);
    const at = (days: number) => allSignals(w, T0 + days * DAY).byTrack;
    expect(at(100).get(w.keyOf({ artist: 'B', title: 'Lasting' }))!.outcome?.kind).toBe('lasting');
    expect(at(100).get(w.keyOf({ artist: 'A', title: 'Crush' }))!.outcome).toBeUndefined();
    expect(at(190).get(w.keyOf({ artist: 'A', title: 'Crush' }))!.outcome?.kind).toBe('crush');
    expect(at(190).get(w.keyOf({ artist: 'A', title: 'Crush' }))!.faded).toBe(true);
  });
});

describe('inbox', () => {
  it('shows each track once, newest trigger, until described or put away', () => {
    const track = { artist: 'Shajarian', title: 'Bidad' };
    const recs = [...background(T0, 20), ws('Shajarian', 'Bidad', T0), ws('Shajarian', 'Bidad', T0 + DAY), ws('Shajarian', 'Bidad', T0 + 2 * DAY)];
    const love = ev({ type: 'love', track, at: T0 + 3 * DAY });
    const w = buildWorld(recs, [love]);
    const items = inbox(w, allSignals(w, T0 + 10 * DAY).byTrack);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ trigger: 'love', key: `love:${love.id}` });

    const described = buildWorld(recs, [love, ev({ type: 'moment', moment: 'm', track, trigger: 'love', felt: [], pulls: [], at: T0 + 4 * DAY })]);
    expect(inbox(described, allSignals(described, T0 + 10 * DAY).byTrack)).toHaveLength(0);

    const dismissed = buildWorld(recs, [love, ev({ type: 'dismiss', key: `love:${love.id}` })]);
    expect(inbox(dismissed, allSignals(dismissed, T0 + 10 * DAY).byTrack)[0].trigger).toBe('repeat');
  });

  it('works with plays alone (manual ones included)', () => {
    const p: Play = { id: 'x', at: T0, artist: 'a', title: 'b', source: 'manual' };
    expect(coverage([p], T0).start).toBeUndefined();
  });
});
