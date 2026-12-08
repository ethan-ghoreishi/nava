import Dexie, { type EntityTable } from 'dexie';
import type { NavaEvent, WsRecord } from '../domain/types';

/** 0: not yet on the NAS · 1: acknowledged · 2: refused by the receiver (kept, and shown in Settings). */
export type Pushed = 0 | 1 | 2;
export type StoredEvent = NavaEvent & { pushed: Pushed; refused?: string };

export interface Kv {
  k: string;
  v: unknown;
}

export interface Cached {
  k: string;
  t: number;
  v: unknown;
}

export const db = new Dexie('nava') as Dexie & {
  ws: EntityTable<WsRecord, 'id'>;
  events: EntityTable<StoredEvent, 'id'>;
  kv: EntityTable<Kv, 'k'>;
  cache: EntityTable<Cached, 'k'>;
};

db.version(1).stores({
  ws: 'id, t',
  events: 'id, at, type, pushed',
  kv: 'k',
  cache: 'k, t',
});

export async function getKv<T>(k: string, fallback: T): Promise<T> {
  const row = await db.kv.get(k);
  return row === undefined ? fallback : (row.v as T);
}

export const setKv = (k: string, v: unknown) => db.kv.put({ k, v });

/** A random id that sorts by time: union-by-id merging needs ids no two devices can share. */
export function newId(): string {
  return `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 13)}`;
}

/** Record something authored here. It reaches the NAS on the next sync. */
export async function record<E extends NavaEvent>(event: Omit<E, 'id' | 'at' | 'v'> & Partial<Pick<E, 'at'>>): Promise<E> {
  const full = { at: Date.now(), ...event, id: newId(), v: 1 } as unknown as E;
  await db.events.add({ ...full, pushed: 0 } as StoredEvent);
  return full;
}
