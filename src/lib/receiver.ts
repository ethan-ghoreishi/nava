// Sync with the NAS receiver. Sync and backup are one mechanism: each device pushes what it
// authored until the receiver acknowledges it, and pulls both logs from where it last stopped.
// Everything is append-only and merged by id, so syncing twice, or from a fresh device, is safe.

import { db, getKv, setKv, type StoredEvent } from './db';
import type { WsRecord } from '../domain/types';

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
  let res: Response;
  try {
    res = await fetch(`${s.url}${query}`, {
      ...init,
      headers: { 'X-Nava-Token': s.token, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      cache: 'no-store',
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
  if (!body.ok) throw new ReceiverError(body.error === 'bad token' ? 'The NAS refused the token. Check it in Settings.' : `The receiver said: ${body.error ?? 'unknown error'}`);
  return body;
}

export interface Health {
  ok: boolean;
  version: number;
  tokenSet: boolean;
  writable: boolean;
  openBasedir: string;
  authed?: boolean;
  last?: { ws: number | null; np: number | null; app: number | null };
}

export const health = (s: ReceiverSettings) => call<Health>(s, '');

/** The basic shape every stored event must have; anything else in it is kept as sent. */
export function eventShapeOk(e: unknown): e is StoredEvent {
  const o = e as Record<string, unknown> | null;
  return !!o && typeof o === 'object' && typeof o.id === 'string' && /^[A-Za-z0-9_.:-]{1,100}$/.test(o.id) && typeof o.type === 'string' && typeof o.at === 'number';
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
    const batch = await db.events.where('pushed').equals(0).limit(200).toArray();
    if (!batch.length) break;
    const events = batch.map(({ pushed: _p, refused: _r, ...e }) => e);
    const r = await call<{ accepted: string[]; rejected: { id: string | null; error: string }[] }>(s, '?log=app', {
      method: 'POST',
      body: JSON.stringify({ events }),
    });
    await db.transaction('rw', db.events, async () => {
      if (r.accepted.length) await db.events.where('id').anyOf(r.accepted).modify({ pushed: 1 });
      for (const x of r.rejected) if (x.id) await db.events.update(x.id, { pushed: 2, refused: x.error });
    });
    result.pushed += r.accepted.length;
    result.refused += r.rejected.length;
    // Anything neither accepted nor refused would loop for ever: stop and try again next time.
    if (r.accepted.length + r.rejected.length < batch.length) break;
  }

  // Pull Nava events from every device.
  let from = await getKv('cursor:app', '');
  for (;;) {
    const r = await call<{ items: { e: unknown }[]; next: string; more: boolean }>(s, `?log=app&from=${encodeURIComponent(from)}`);
    const incoming = r.items.map((i) => i.e).filter(eventShapeOk);
    await db.transaction('rw', db.events, db.kv, async () => {
      const have = new Set((await db.events.where('id').anyOf(incoming.map((e) => e.id)).primaryKeys()) as string[]);
      const fresh = incoming.filter((e) => !have.has(e.id)).map((e) => ({ ...e, pushed: 1 as const }));
      await db.events.bulkPut(fresh);
      await setKv('cursor:app', r.next);
      result.pulledEvents += fresh.length;
    });
    from = r.next;
    if (!r.more) break;
  }

  // Pull what Web Scrobbler sent.
  from = await getKv('cursor:ws', '');
  for (;;) {
    const r = await call<{ items: { id: string; t: number; b: unknown }[]; next: string; more: boolean }>(s, `?log=ws&from=${encodeURIComponent(from)}`);
    const rows: WsRecord[] = r.items.filter((i) => typeof i.id === 'string' && typeof i.t === 'number').map((i) => ({ id: i.id, t: i.t, body: i.b }));
    await db.transaction('rw', db.ws, db.kv, async () => {
      await db.ws.bulkPut(rows);
      await setKv('cursor:ws', r.next);
    });
    result.pulledWs += rows.length;
    from = r.next;
    if (!r.more) break;
  }

  const now = await call<{ now: unknown }>(s, '?now=1');
  await setKv('now', now.now);
  await setKv('lastSync', result);
  return result;
}
