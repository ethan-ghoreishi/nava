import { safeUrl, validTime } from './text';
import type { NavaEvent, TrackRef, WsRecord } from './types';

const text = (x: unknown): x is string => typeof x === 'string' && !!x.trim();
const list = (x: unknown) => Array.isArray(x) && x.every(text);
const flag = (x: unknown) => x === undefined || typeof x === 'boolean';

function ref(x: TrackRef) {
  return !!x && text(x.artist) && text(x.title) &&
    (x.album === undefined || typeof x.album === 'string') &&
    (x.appleId === undefined || (Number.isSafeInteger(x.appleId) && x.appleId > 0)) &&
    [x.url, x.appleUrl, x.art].every((url) => url === undefined || !!safeUrl(url)) &&
    (!x.appleUrl || /^https:\/\/music\.apple\.com\//.test(x.appleUrl));
}

export function validWs(value: unknown): value is WsRecord {
  const r = value as WsRecord;
  return !!r && text(r.id) && validTime(r.t) && 'body' in r;
}

/** Same checks for a backup, a receiver page and rows already on this device. */
export function validEvent(value: unknown): value is NavaEvent {
  const e = value as NavaEvent;
  if (!e || e.v !== 1 || !text(e.id) || !/^[A-Za-z0-9_.:-]{1,100}$/.test(e.id) || !validTime(e.at)) return false;
  if ('track' in e && !ref(e.track)) return false;
  switch (e.type) {
    case 'play': return ref(e.track) && (e.heard === undefined || validTime(e.heard));
    case 'discovery':
    case 'love': return ref(e.track);
    case 'seed': return ref(e.track) && flag(e.removed);
    case 'link': return ref(e.track) && (e.url === null || !!safeUrl(e.url));
    case 'verdict': return ref(e.track) && ['mode', 'artist', 'wildcard', 'contrast'].includes(e.thread)
      && typeof e.keep === 'boolean' && (e.because === undefined || text(e.because));
    case 'admire': return ref(e.track) && ['yes', 'no', null].includes(e.value);
    case 'moment': return ref(e.track) && text(e.moment) && list(e.felt) && list(e.pulls) && flag(e.deleted)
      && [e.note, e.dastgah, e.sounds].every((x) => x === undefined || typeof x === 'string')
      && (e.resists === undefined || list(e.resists)) && (e.enjoyment === undefined || ['yes', 'mixed', 'no'].includes(e.enjoyment))
      && ['repeat', 'return', 'love', 'paste', 'seed', 'chosen'].includes(e.trigger);
    case 'merge': return ref(e.from) && (e.into === null || ref(e.into));
    case 'artist-merge': return text(e.from) && (e.into === null || text(e.into));
    case 'artist': return text(e.artist) && (e.persian === null || typeof e.persian === 'boolean');
    case 'dismiss': return text(e.key);
    case 'experiment': return text(e.experiment) && text(e.question) && text(e.kind) && flag(e.deleted)
      && [e.a, e.b].every((t) => t === undefined || ref(t))
      && [e.answer, e.note].every((x) => x === undefined || typeof x === 'string');
    case 'notme': return text(e.finding) && flag(e.back);
    default: return false;
  }
}
