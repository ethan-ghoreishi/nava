// Everything the pages show, derived from the two streams whenever either changes.
import { liveQuery } from 'dexie';
import { db } from './db';
import { buildWorld, type World } from '../domain/world';
import { allSignals, type Coverage, type Signals } from '../domain/signals';
import { inbox, type InboxItem } from '../domain/inbox';
import { parseNow } from '../domain/parse';
import type { ReceiverSettings, SyncResult } from './receiver';
import { clock, errorText, ui } from './ui.svelte';

export interface Snapshot {
  ready: boolean;
  world: World;
  coverage: Coverage;
  signals: Map<string, Signals>;
  inbox: InboxItem[];
  nowLine?: unknown;
  receiver?: ReceiverSettings;
  lastSync?: SyncResult;
  syncError?: string;
  /** Authored here, not yet on the NAS. */
  pending: number;
  /** Refused by the receiver: kept here, listed in Settings. */
  refused: number;
  wsCount: number;
  skipped: number;
}

function empty(): Snapshot {
  const world = buildWorld([], []);
  const { coverage, byTrack } = allSignals(world, Date.now());
  return { ready: false, world, coverage, signals: byTrack, inbox: [], pending: 0, refused: 0, wsCount: 0, skipped: 0 };
}

class Store {
  snap = $state.raw<Snapshot>(empty());
  now = $derived(parseNow(this.snap.nowLine, clock.now));

  tick() {
    const previous = clock.now;
    clock.now = Date.now();
    if (new Date(previous).toDateString() === new Date(clock.now).toDateString()) return;
    const { world } = this.snap;
    const { coverage, byTrack } = allSignals(world, clock.now);
    this.snap = { ...this.snap, coverage, signals: byTrack, inbox: inbox(world, byTrack) };
  }
}
export const store = new Store();

// A sync heartbeat only changes kv. Keep it off the expensive listening-history path.
const failed = (e: unknown) => (ui.storageError = errorText(e));
liveQuery(() => db.transaction('r', db.ws, db.events, () => Promise.all([db.ws.toArray(), db.events.toArray()]))).subscribe({
  next: ([ws, events]) => {
    const world = buildWorld(ws, events);
    const { coverage, byTrack } = allSignals(world, Date.now());
    store.snap = {
      ...store.snap, ready: true, world, coverage, signals: byTrack, inbox: inbox(world, byTrack),
      pending: events.filter((e) => e.pushed === 0).length,
      refused: events.filter((e) => e.pushed === 2).length,
      wsCount: ws.length,
    };
  },
  error: failed,
});

liveQuery(() => db.kv.toArray()).subscribe({
  next: (kv) => {
    const k = new Map(kv.map((r) => [r.k, r.v]));
    store.snap = {
      ...store.snap,
      nowLine: k.get('now'),
      receiver: k.get('receiver') as ReceiverSettings | undefined,
      lastSync: k.get('lastSync') as SyncResult | undefined,
      syncError: k.get('syncError') as string | undefined,
      skipped: ['skipped:ws', 'skipped:app', 'torn:ws', 'torn:app'].reduce((n, key) => n + Number(k.get(key) ?? 0), 0),
    };
  },
  error: failed,
});
