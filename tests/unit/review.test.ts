import { describe, expect, it } from 'vitest';
import { buildWorld } from '../../src/domain/world';
import { allSignals, DAY } from '../../src/domain/signals';
import { detour, guidedSeeds, hitRates, toHear, unfamiliar } from '../../src/domain/explore';
import { lastingVsCrush, listenAgain, portrait, questions } from '../../src/domain/lab';
import { reflectionPrompt } from '../../src/domain/prompt';
import { inbox } from '../../src/domain/inbox';
import { parseExport } from '../../src/lib/backup';
import { sourceLink, playerFor } from '../../src/lib/links';
import type { NavaEvent } from '../../src/domain/types';

const at = Date.UTC(2026, 0, 1);
const track = { artist: 'One', title: 'Dashti' };
let next = 0;
const event = (e: Record<string, unknown>) => ({ id: String(++next), v: 1, at, track, ...e }) as NavaEvent;
const moment = (e: Record<string, unknown> = {}) => event({ type: 'moment', trigger: 'chosen', moment: String(next), felt: [], pulls: [], ...e });
const ws = (day: number, title: string, name = 'scrobble', isLoved = true) => ({
  id: String(++next), t: at + day * DAY, body: { eventName: name, data: { song: { parsed: { artist: track.artist, track: title } }, isLoved } },
});

describe('evidence boundaries', () => {
  it('does not backdate an edit or clear a later repeat by editing an old card', () => {
    const history = [...Array.from({ length: 220 }, (_, i) => ws(i, 'Other' + i)), ...[1, 2, 3].map((i) => ws(i, track.title))];
    const world = buildWorld(history, [moment({ moment: 'm', felt: ['sad'] }), moment({ moment: 'm', at: at + 200 * DAY, felt: ['awe'] })]);
    const signals = allSignals(world, at + 210 * DAY).byTrack;
    expect(lastingVsCrush(world, signals).comparison.units).toHaveLength(0);
    expect(lastingVsCrush(world, signals).hindsight).toHaveLength(1);
    expect(inbox(world, signals)[0].trigger).toBe('repeat');
  });

  it('keeps reactions with the listen that elicited them and excludes unanswered admiration', () => {
    const w = buildWorld([], [moment({ sounds: 'sad', felt: ['comforted'] }), moment({ sounds: 'bright', felt: ['moved'] })]);
    expect(questions(w)[1].answers.map((a) => a.words)).toEqual([0, 1, 0]);
    expect(listenAgain(w, new Map())?.evidence).toContain('comfort');
    expect(portrait(buildWorld([], [moment()])).tracks).toBe(0);
  });

  it('pairs opposite responses to the same feature without inferring a cause', () => {
    const w = buildWorld([], [moment({ pulls: ['voice'] }), moment({ track: { ...track, title: 'Two' }, resists: ['voice'], at: at + 1 })]);
    expect(listenAgain(w, new Map())?.tracks.map((t) => t.title)).toEqual(['Two', 'Dashti']);
    expect(detour(w, 0).because).toContain('the voice in Dashti');
    expect(unfamiliar(w, [{ artist: 'One' }, { artist: 'two' }, { artist: 'Two' }])).toEqual([{ artist: 'two' }]);
  });

  it('does not convert a mode-like title or an explicit dislike into a preference', () => {
    const w = buildWorld([], [event({ type: 'seed' }), moment({ enjoyment: 'no' })]);
    expect(guidedSeeds(w, new Map(), at)).toEqual({ artists: [], mode: undefined });
    expect(guidedSeeds(buildWorld([], [event({ type: 'seed' })]), new Map(), at).mode).toBeUndefined();
  });

  it('preserves Explore provenance through a later seed, excludes its notes and counts the latest verdict once', () => {
    const opened = event({ type: 'discovery' });
    const w = buildWorld([], [opened, event({ type: 'seed', at: at + 1 }), moment({ note: 'excluded', at: at + 3 }),
      event({ type: 'verdict', thread: 'artist', keep: true, at: at + 2 }), event({ type: 'verdict', thread: 'artist', keep: false, at: at + 4 })]);
    expect(portrait(w)).toMatchObject({ tracks: 0, explore: 1 });
    expect(reflectionPrompt(w, new Map(), portrait(w), [], [])).not.toContain('excluded');
    expect(hitRates(w).artist).toEqual({ kept: 0, total: 1 });
    expect(toHear(w)).toHaveLength(0);
    expect(buildWorld([], [opened]).tracks.size).toBe(0);
  });

  it('applies Web Scrobbler unlove without removing an independent Nava mark', () => {
    const rows = [ws(1, 'Song', 'loved', false), ws(0, 'Song', 'loved')];
    expect(inbox(buildWorld(rows, []), new Map())).toHaveLength(0);
    expect(inbox(buildWorld(rows, [event({ type: 'love', track: { ...track, title: 'Song' } })]), new Map())).toHaveLength(1);
  });
});

describe('untrusted files and player links', () => {
  it('reports invalid or repeated rows and keeps valid rows', () => {
    const good = moment({ enjoyment: 'yes' });
    const events = [good, good, event({ type: 'dismiss', key: 'x', track: null }), moment({ note: 'ن'.repeat(17000) }), moment({ pulls: 'x' }), moment({ at: 9e17 }), event({ type: 'verdict', thread: 'constructor', keep: true }),
      moment({ track: { ...track, appleUrl: 'javascript:void(0)' } }), moment({ track: { ...track, title: 1 } })];
    const result = parseExport(JSON.stringify({ app: 'nava', format: 1, ws: [null], events }));
    expect(result.events).toHaveLength(1);
    expect(result.rejected).toHaveLength(9);
    expect(() => parseExport('{"app":"nava","format":1}')).toThrow(/Incomplete/);
  });

  it('canonicalises exact provider links and rejects unrelated hosts, private paths and lists', () => {
    expect(sourceLink('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=other')?.src).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?playsinline=1');
    expect(sourceLink('https://open.spotify.com/intl-fr/track/0Lr4kGOYn9l83EjuK6cZFQ?si=tracking')?.src).toBe('https://open.spotify.com/embed/track/0Lr4kGOYn9l83EjuK6cZFQ');
    expect(sourceLink('https://m.soundcloud.com/forss/flickermood?secret_token=hidden')?.src).not.toContain('hidden');
    for (const url of ['https://example.com/?v=dQw4w9WgXcQ', 'https://soundcloud.com/u/sets/album', 'https://soundcloud.com/u/song/s-private', 'https://youtu.be.evil.example/dQw4w9WgXcQ']) expect(sourceLink(url)).toBeUndefined();
    expect(playerFor({ ...track, appleId: 11, appleUrl: 'https://unrelated.example' })?.src).toBe('https://embed.music.apple.com/gb/song/11');
  });
});
