// Export everything to one JSON file, and read such a file back. Importing is the same union
// by id as syncing: it can only add what's missing, never overwrite or remove.

import { db, type StoredEvent } from './db';
import { validEvent, validWs } from '../domain/validate';
import type { WsRecord } from '../domain/types';

export interface ExportFile {
  app: 'nava';
  format: 1;
  exported: string;
  ws: WsRecord[];
  events: Omit<StoredEvent, 'pushed' | 'refused'>[];
}

export async function exportAll(): Promise<Blob> {
  const [ws, events] = await db.transaction('r', db.ws, db.events, () => Promise.all([db.ws.toArray(), db.events.toArray()]));
  const file: ExportFile = {
    app: 'nava',
    format: 1,
    exported: new Date().toISOString(),
    ws,
    events: events.map(({ pushed: _p, refused: _r, ...e }) => e),
  };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

export interface ImportResult {
  ws: number;
  events: number;
  /** Rows that weren't valid, listed rather than dropped silently. */
  rejected: string[];
}

export function parseExport(text: string): { ws: WsRecord[]; events: StoredEvent[]; rejected: string[] } {
  let data: Partial<ExportFile>;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't JSON.");
  }
  if (data?.app !== 'nava' || data.format !== 1) throw new Error("That isn't a Nava export.");
  if (!Array.isArray(data.ws) || !Array.isArray(data.events)) throw new Error('Incomplete Nava export.');
  const rejected: string[] = [];
  const wsIds = new Set<string>();
  const eventIds = new Set<string>();
  const ws: WsRecord[] = [];
  for (const [i, r] of data.ws.entries()) {
    if (validWs(r) && !wsIds.has(r.id)) {
      wsIds.add(r.id);
      ws.push({ id: r.id, t: r.t, body: r.body });
    }
    else rejected.push(`Web Scrobbler record ${i + 1}`);
  }
  const events: StoredEvent[] = [];
  for (const [i, e] of data.events.entries()) {
    // Imported events still need to reach the NAS if they never did: the receiver ignores nothing, clients dedupe by id.
    // Leave room for the receiver's envelope within its 32 KiB limit.
    if (validEvent(e) && !eventIds.has(e.id) && new TextEncoder().encode(JSON.stringify(e)).length <= 32704) {
      eventIds.add(e.id);
      events.push({ ...e, pushed: 0 });
    }
    else rejected.push(`event ${i + 1}`);
  }
  return { ws, events, rejected };
}

export async function importExport(text: string): Promise<ImportResult> {
  const { ws, events, rejected } = parseExport(text);
  return db.transaction('rw', db.ws, db.events, async () => {
    const haveWs = new Set((await db.ws.toCollection().primaryKeys()) as string[]);
    const haveEv = new Set((await db.events.toCollection().primaryKeys()) as string[]);
    const newWs = ws.filter((r) => !haveWs.has(r.id));
    const newEv = events.filter((e) => !haveEv.has(e.id));
    await db.ws.bulkAdd(newWs);
    await db.events.bulkAdd(newEv);
    return { ws: newWs.length, events: newEv.length, rejected };
  });
}
