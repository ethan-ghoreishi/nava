// Everything the pages show, derived from the two streams whenever either changes.
import { liveQuery } from 'dexie';
import { db, type Kv } from './db';
import { buildWorld, type World } from '../domain/world';
import { allSignals, type Coverage, type Signals } from '../domain/signals';
import { inbox, type InboxItem } from '../domain/inbox';
import { parseNow, type NowPlaying } from '../domain/parse';
import type { ReceiverSettings, SyncResult } from './receiver';
import { errorText, ui } from './ui.svelte';

export interface Snapshot {
  ready: boolean;
  world: World;
  coverage: Coverage;
  signals: Map<string, Signals>;
  inbox: InboxItem[];
  now?: NowPlaying;
  receiver?: ReceiverSettings;
  lastSync?: SyncResult;
  syncError?: string;
  /** Authored here, not yet on the NAS. */
  pending: number;
  /** Refused by the receiver: kept here, listed in Settings. */
  refused: number;
  wsCount: number;
}

function empty(): Snapshot {
  const world = buildWorld([], []);
  const { coverage, byTrack } = allSignals(world, Date.now());
  return { ready: false, world, coverage, signals: byTrack, inbox: [], pending: 0, refused: 0, wsCount: 0 };
}

class Store {
  snap = $state.raw<Snapshot>(empty());
}
export const store = new Store();

// shortcut: rebuilds everything on any change; fine for years of personal listening, memoise per stream if it ever lags.
liveQuery(async () => {
  const [ws, events, kv] = await Promise.all([db.ws.toArray(), db.events.toArray(), db.kv.toArray()]);
  return { ws, events, kv };
}).subscribe({
  next: ({ ws, events, kv }) => {
    const k = new Map(kv.map((r: Kv) => [r.k, r.v]));
    const now = Date.now();
    const world = buildWorld(ws, events);
    const { coverage, byTrack } = allSignals(world, now);
    store.snap = {
      ready: true,
      world,
      coverage,
      signals: byTrack,
      inbox: inbox(world, byTrack),
      now: parseNow(k.get('now'), now),
      receiver: k.get('receiver') as ReceiverSettings | undefined,
      lastSync: k.get('lastSync') as SyncResult | undefined,
      syncError: k.get('syncError') as string | undefined,
      pending: events.filter((e) => e.pushed === 0).length,
      refused: events.filter((e) => e.pushed === 2).length,
      wsCount: ws.length,
    };
    ui.storageError = '';
  },
  error: (e) => (ui.storageError = errorText(e)),
});
