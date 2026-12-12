// Sync with the NAS receiver. Each device pushes what it
// authored until the receiver acknowledges it, and pulls both logs from where it last stopped.
// Everything is append-only and merged by id, so syncing twice, or from a fresh device, is safe.

import { db, getKv, setKv, type StoredEvent } from './db';
import type { WsRecord } from '../domain/types';
import { validEvent, validWs } from '../domain/validate';

export const DEFAULT_URL = 'https://ds220plus.taild1d1f7.ts.net/nava/nava.php';

export interface ReceiverSettings {
  url: string;
  token: string;
}

export interface SyncResult {
  pushed: number;
  refused: number;
  pulledEvents: number;
  pulledWs: number;
  at: number;
}

export class ReceiverError extends Error {}

export async function getReceiver(): Promise<ReceiverSettings | undefined> {
  const s = await getKv<ReceiverSettings | null>('receiver', null);
  return s?.url && s.token ? s : undefined;
}

/** Tokens are typed or pasted: spaces and case don't matter. */
export const cleanToken = (t: string) => t.replace(/[\s-]+/g, '').toLowerCase();

/** The webhook URL for Web Scrobbler: its write-only key is derived from the app token, as the receiver does. */
export async function webhookUrl(s: ReceiverSettings): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`nava-scrobble:${s.token}`)));
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${s.url}?k=${hex.slice(0, 24)}`;
}

async function call<T>(s: ReceiverSettings, query: string, init: RequestInit = {}): Promise<T> {
  if (s.url !== DEFAULT_URL && !/^https:\/\/[a-z0-9-]+\.direct\.quickconnect\.to\/nava\/nava\.php$/i.test(s.url)
    && !(import.meta.env.MODE === 'test' && /^http:\/\/127\.0\.0\.1:\d+\/nava\.php$/.test(s.url))) {
    throw new ReceiverError('Use the HTTPS Nava receiver address for Tailscale or QuickConnect.');
  }
  let res: Response;
  try {
    res = await fetch(`${s.url}${query}`, {
      ...init,
      headers: { 'X-Nava-Token': s.token, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ReceiverError("Couldn't reach the NAS. On the iPhone, is Tailscale on? On the Mac, are you on home Wi-Fi?");
  }
  let body: { ok?: boolean; error?: string } & T;
  try {
    body = await res.json();
  } catch {
    throw new ReceiverError(`The NAS answered, but not as Nava's receiver (HTTP ${res.status}). Check the address.`);
  }
  if (!res.ok || !body || typeof body !== 'object') throw new ReceiverError('Unexpected response from the NAS.');
  if (body.ok !== true) throw new ReceiverError(body.error === 'bad token' ? 'The NAS refused the token. Check it in Settings.' : `The receiver said: ${body.error ?? 'unknown error'}`);
  return body;
}

export interface Health {
  ok: boolean;
  version: number;
  service: string;
  tokenSet?: boolean;
  writable: boolean;
  openBasedir?: string;
  authed?: boolean;
  last?: { ws: number | null; np: number | null; app: number | null };
}

export const health = (s: ReceiverSettings) => call<Health>(s, '');

interface Page {
  items: { e?: unknown; id?: string; t?: number; b?: unknown }[];
  next: string;
  more: boolean;
  skipped: number;
  torn?: boolean;
}

function position(cursor: string) {
  if (!cursor) return 0;
  const m = /^(\d{4})-(0[1-9]|1[012]):(\d{1,9})$/.exec(cursor);
  if (!m) throw new ReceiverError('Invalid NAS cursor.');
  return (+m[1] * 12 + +m[2]) * 1e9 + +m[3];
}

async function pull(s: ReceiverSettings, log: 'app' | 'ws', result: SyncResult) {
  const cursor = 'cursor:' + log;
  for (;;) {
    const from = await getKv(cursor, '');
    const page = await call<Page>(s, '?log=' + log + '&from=' + encodeURIComponent(from));
    if (!Array.isArray(page.items) || typeof page.next !== 'string' || typeof page.more !== 'boolean' ||
      !Number.isSafeInteger(page.skipped) || page.skipped < 0 || position(page.next) < position(from) ||
      ((page.more || page.items.length || page.skipped) && position(page.next) === position(from))) {
      throw new ReceiverError('The receiver returned an invalid or stalled page. Sync stopped.');
    }
    await db.transaction('rw', db.kv, db.events, db.ws, async () => {
      if (from !== await getKv(cursor, '')) return; // Another tab already moved this cursor.
      let skipped = page.skipped;
      if (log === 'app') {
        const incoming = new Map<string, StoredEvent>();
        for (const row of page.items) {
          const e = row?.e;
          if (!validEvent(e)) skipped++;
          else if (!incoming.has(e.id)) incoming.set(e.id, { ...e, pushed: 1 });
        }
        const have = await db.events.where('id').anyOf([...incoming.keys()]).primaryKeys();
        for (const id of have) incoming.delete(id);
        await db.events.bulkAdd([...incoming.values()]);
        result.pulledEvents += incoming.size;
      } else {
        const incoming = new Map<string, WsRecord>();
        for (const row of page.items) {
          const r = { id: row?.id, t: row?.t, body: row?.b };
          if (!validWs(r) || r.body === undefined) skipped++;
          else if (!incoming.has(r.id)) incoming.set(r.id, r);
        }
        const have = await db.ws.where('id').anyOf([...incoming.keys()]).primaryKeys();
        for (const id of have) incoming.delete(id);
        await db.ws.bulkAdd([...incoming.values()]);
        result.pulledWs += incoming.size;
      }
      if (skipped) await setKv('skipped:' + log, await getKv('skipped:' + log, 0) + skipped);
      if (!!page.torn !== await getKv('torn:' + log, false)) await setKv('torn:' + log, !!page.torn);
      if (page.next !== from) await setKv(cursor, page.next);
    });
    if (!page.more) break;
  }
}

let running: Promise<SyncResult> | undefined;

/** One sync at a time; a second call while one runs gets the same result. */
export function sync(): Promise<SyncResult> {
  running ??= run().finally(() => (running = undefined));
  return running;
}

async function run(): Promise<SyncResult> {
  const s = await getReceiver();
  if (!s) throw new ReceiverError('Add the NAS address and token in Settings first.');
  const result: SyncResult = { pushed: 0, refused: 0, pulledEvents: 0, pulledWs: 0, at: Date.now() };

  // Push what this device authored, oldest first, until the receiver acknowledges it.
  for (;;) {
    const batch = await db.events.where('pushed').equals(0).limit(25).toArray();
    if (!batch.length) break;
    const events = batch.map(({ pushed: _p, refused: _r, ...e }) => e);
    const r = await call<{ accepted: string[]; rejected: { id: string | null; error: string }[] }>(s, '?log=app', {
      method: 'POST',
      body: JSON.stringify({ events }),
    });
    const pending = new Set(batch.map((e) => e.id));
    if (!Array.isArray(r.accepted) || !Array.isArray(r.rejected) ||
        !r.accepted.every((id) => pending.delete(id)) ||
        !r.rejected.every((x) => x && x.id && typeof x.error === 'string' && pending.delete(x.id)) || pending.size) {
      throw new ReceiverError('The receiver did not acknowledge this batch. Changes are still on this device.');
    }
    await db.transaction('rw', db.events, async () => {
      if (r.accepted.length) await db.events.where('id').anyOf(r.accepted).modify({ pushed: 1 });
      for (const x of r.rejected) if (x.id) await db.events.update(x.id, { pushed: 2, refused: x.error });
    });
    result.pushed += r.accepted.length;
    result.refused += r.rejected.length;
  }

  await pull(s, 'app', result);
  await pull(s, 'ws', result);

  const now = await call<{ now: unknown }>(s, '?now=1');
  if (!('now' in now)) throw new ReceiverError('Missing playback status from the NAS.');
  result.at = Date.now();
  await setKv('now', now.now);
  await setKv('lastSync', result);
  return result;
}
