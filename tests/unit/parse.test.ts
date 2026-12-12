import { describe, expect, it } from 'vitest';
import song from '../fixtures/ws-song.json';
import { parseNow, parseWs } from '../../src/domain/parse';
import type { WsRecord } from '../../src/domain/types';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const rec = (id: string, body: unknown, t = 1765190500000): WsRecord => ({ id, t, body });

describe('Web Scrobbler webhook', () => {
  it('reads a scrobble: start time in seconds, art, url, source', () => {
    const { plays, unreadable } = parseWs([
      rec('2026-12:0', { eventName: 'scrobble', time: 1765190420000, data: { song, songs: [song], currentlyPlaying: false } }),
    ]);
    expect(unreadable).toBe(0);
    expect(plays).toHaveLength(1);
    expect(plays[0]).toMatchObject({
      artist: 'Mohammad Reza Shajarian',
      title: 'Bidad',
      at: 1765190000000,
      duration: 412,
      source: 'SoundCloud',
      url: 'https://soundcloud.com/someuser/bidad-shajarian',
      art: 'https://i1.sndcdn.com/artworks-000123-abc-t500x500.jpg',
    });
  });

  it('prefers values edited in Web Scrobbler (processed) over parsed ones', () => {
    const edited = clone(song);
    edited.parsed.artist = 'some uploader';
    edited.processed.artist = 'محمدرضا شجریان';
    const { plays } = parseWs([rec('a', { eventName: 'scrobble', data: { song: edited } })]);
    expect(plays[0].artist).toBe('محمدرضا شجریان');
  });

  it('counts a scrobble that arrives twice once, and reads every song of a batch', () => {
    const second = clone(song);
    second.parsed.track = 'Morgh-e Sahar';
    second.metadata.startTimestamp = 1765190500;
    const body = { eventName: 'scrobble', data: { song, songs: [song, second] } };
    const { plays } = parseWs([rec('a', body), rec('b', body)]);
    expect(plays.map((p) => p.title)).toEqual(['Bidad', 'Morgh-e Sahar']);
  });

  it('reads ♥ and un-♥', () => {
    const { loves } = parseWs([
      rec('a', { eventName: 'loved', time: 1765190600000, data: { song, isLoved: true } }),
      rec('b', { eventName: 'loved', time: 1765190700000, data: { song, isLoved: false } }),
    ]);
    expect(loves.map((l) => [l.at, l.loved, l.track.title])).toEqual([
      [1765190600000, true, 'Bidad'],
      [1765190700000, false, 'Bidad'],
    ]);
  });

  it('counts malformed records instead of dropping them silently', () => {
    const noTitle = clone(song);
    noTitle.parsed.track = '   ';
    const { plays, unreadable } = parseWs([
      rec('a', 'not json'),
      rec('b', { eventName: 'scrobble', data: {} }),
      rec('c', { eventName: 'scrobble', data: { song: noTitle } }),
      rec('d', { eventName: 'mystery' }),
    ]);
    expect(plays).toHaveLength(0);
    expect(unreadable).toBe(4);
  });

  it('keeps only http(s) links', () => {
    const bad = clone(song);
    bad.parsed.originUrl = 'javascript:alert(1)';
    bad.parsed.trackArt = 'data:image/png;base64,xx';
    const { plays } = parseWs([rec('a', { eventName: 'scrobble', data: { song: bad } })]);
    expect(plays[0].url).toBeUndefined();
    expect(plays[0].art).toBeUndefined();
  });

  it('falls back to the send time when the start time is missing', () => {
    const s = clone(song) as typeof song & { metadata: Record<string, unknown> };
    delete s.metadata.startTimestamp;
    const { plays } = parseWs([rec('a', { eventName: 'scrobble', time: 1765199999000, data: { song: s } })]);
    expect(plays[0].at).toBe(1765199999000);
  });
});

describe('now playing', () => {
  const line = (eventName: string, t: number) => ({ v: 1, t, b: { eventName, data: { song } } });
  it('shows what is playing', () => {
    expect(parseNow(line('nowplaying', 1765190010000), 1765190100000)).toMatchObject({ state: 'playing', track: { title: 'Bidad' } });
    expect(parseNow(line('paused', 1765190010000), 1765190100000)?.state).toBe('paused');
  });
  it('forgets it once the track must have ended', () => {
    expect(parseNow(line('nowplaying', 1765190010000), 1765190010000 + 412_000 + 6 * 60_000)).toBeUndefined();
  });
});

import apple from '../fixtures/apple-search.json';
import sc from '../fixtures/oembed-soundcloud.json';
import yt from '../fixtures/oembed-youtube.json';
import { parseApple, parseOembed } from '../../src/domain/parse';

describe('Apple search and oEmbed', () => {
  it('keeps Apple catalogue links without raw media', () => {
    const songs = parseApple(apple);
    expect(songs[0]).toMatchObject({ artist: 'Abdolvahab Shahidi', title: 'Dashti', appleId: 6793094487, released: '1991' });
    expect(songs[0].appleUrl).toContain('music.apple.com/gb/album/');
    expect(songs[0]).not.toHaveProperty('preview');
    expect(songs[0]).not.toHaveProperty('art');
    expect(parseApple({ results: [{ wrapperType: 'artist' }, { wrapperType: 'track', kind: 'song' }] })).toEqual([]);
    expect(parseApple('nonsense')).toEqual([]);
  });

  it('suggests editable oEmbed metadata and leaves a missing artist blank', () => {
    expect(parseOembed(sc, 'https://soundcloud.com/forss/flickermood')).toMatchObject({ artist: 'Forss', title: 'Flickermood' });
    expect(parseOembed(yt, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toMatchObject({ artist: 'Rick Astley', title: 'Never Gonna Give You Up (Official Video) (4K Remaster)' });
    expect(parseOembed({ title: 'Shajarian - Bidad', author_name: 'Music Channel - Topic' }, 'https://youtu.be/x')).toMatchObject({ artist: 'Shajarian', title: 'Bidad' });
    expect(parseOembed({ title: 'Autor - Live' }, 'https://open.spotify.com/track/0Lr4kGOYn9l83EjuK6cZFQ')).toMatchObject({ artist: '', title: 'Autor - Live' });
    expect(parseOembed({}, 'x')).toBeUndefined();
  });
});
