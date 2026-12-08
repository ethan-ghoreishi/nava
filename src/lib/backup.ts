// Export everything to one JSON file, and read such a file back. Importing is the same union
// by id as syncing: it can only add what's missing, never overwrite or remove.

import { db, type StoredEvent } from './db';
import { eventShapeOk } from './receiver';
import type { WsRecord } from '../domain/types';

export interface ExportFile {
  app: 'nava';
  format: 1;
  exported: string;
  ws: WsRecord[];
  events: Omit<StoredEvent, 'pushed' | 'refused'>[];
}

export async function exportAll(): Promise<Blob> {
  const [ws, events] = await Promise.all([db.ws.toArray(), db.events.toArray()]);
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
  const rejected: string[] = [];
  const ws: WsRecord[] = [];
  for (const [i, r] of (Array.isArray(data.ws) ? data.ws : []).entries()) {
    if (r && typeof r.id === 'string' && typeof r.t === 'number' && 'body' in r) ws.push({ id: r.id, t: r.t, body: r.body });
    else rejected.push(`Web Scrobbler record ${i + 1}`);
  }
  const events: StoredEvent[] = [];
  for (const [i, e] of (Array.isArray(data.events) ? data.events : []).entries()) {
    // Imported events still need to reach the NAS if they never did: the receiver ignores nothing, clients dedupe by id.
    if (eventShapeOk(e)) events.push({ ...e, pushed: 0 } as StoredEvent);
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
