import type { TrackRef } from '../domain/types';
import { cleanTitle, safeUrl, urlKey } from '../domain/text';

const q = (t: TrackRef) => encodeURIComponent(`${t.artist} ${cleanTitle(t.title)}`);

/** Only public, single-track links. Never inject oEmbed HTML or forward share tokens. */
export function sourceLink(input?: string) {
  const value = safeUrl(input);
  if (!value) return;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.port) return;
  const host = url.hostname;
  const path = url.pathname;
  if (urlKey(value) && /^\/[\w-]+\/[\w-]+\/?$/.test(path)) {
    const link = 'https://soundcloud.com' + path;
    return { provider: 'SoundCloud', link, src: 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(link) + '&auto_play=false&show_comments=false', height: 166 };
  }
  const id = host === 'youtu.be' ? path.slice(1)
    : /^(www\.|m\.|music\.)?youtube\.com$/.test(host)
      ? path === '/watch' ? url.searchParams.get('v') : path.match(/^\/(?:shorts|embed|live)\/([\w-]+)$/)?.[1]
      : undefined;
  if (id && /^[\w-]{11}$/.test(id)) {
    return { provider: 'YouTube', link: 'https://www.youtube.com/watch?v=' + id, src: 'https://www.youtube-nocookie.com/embed/' + id + '?playsinline=1', height: 224 };
  }
  const spotifyId = host === 'open.spotify.com' && path.match(/^\/(?:intl-[a-z]+\/)?track\/([a-zA-Z0-9]{22})\/?$/)?.[1];
  if (spotifyId) {
    return { provider: 'Spotify', link: 'https://open.spotify.com/track/' + spotifyId, src: 'https://open.spotify.com/embed/track/' + spotifyId, height: 152 };
  }
}

export function playerFor(t: TrackRef & { linked?: string }) {
  const source = sourceLink(t.linked ?? t.url);
  if (source) return source;
  if (t.appleId && Number.isSafeInteger(t.appleId)) {
    const link = t.appleUrl && /^https:\/\/music\.apple\.com\//.test(t.appleUrl) ? t.appleUrl : 'https://music.apple.com/gb/song/' + t.appleId;
    return { provider: 'Apple Music', link, src: link.replace('https://music.apple.com/', 'https://embed.music.apple.com/'), height: 175 };
  }
}

function direct(t: TrackRef & { linked?: string }, provider: string) {
  for (const address of [t.linked, t.url]) {
    const source = sourceLink(address);
    if (source?.provider === provider) return source.link;
  }
}

export const soundcloud = (t: TrackRef) => direct(t, 'SoundCloud') ?? `https://soundcloud.com/search/sounds?q=${q(t)}`;
export const youtube = (t: TrackRef) => direct(t, 'YouTube') ?? `https://www.youtube.com/results?search_query=${q(t)}`;
export const spotify = (t: TrackRef) => direct(t, 'Spotify') ?? `https://open.spotify.com/search/${q(t)}`;
export const appleMusic = (t: TrackRef) => t.appleUrl && /^https:\/\/music\.apple\.com\//.test(t.appleUrl) ? t.appleUrl : `https://music.apple.com/gb/search?term=${q(t)}`;
export const ganjoor = (t: TrackRef) => `https://ganjoor.net/search?s=${encodeURIComponent(cleanTitle(t.title))}`;
