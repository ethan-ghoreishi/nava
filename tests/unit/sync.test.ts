// Sync against the real receiver (nas/nava.php under PHP's built-in server): the client and
// the NAS must agree on the protocol, and two devices must converge.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Dexie from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import song from '../fixtures/ws-song.json';

const token = 'synctesttokenabcdefghjk';
let dir = '';
let server: ChildProcess;
let url = '';

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nava-sync-'));
  mkdirSync(join(dir, 'web'));
  mkdirSync(join(dir, 'data'));
  copyFileSync('nas/nava.php', join(dir, 'web/nava.php'));
  writeFileSync(join(dir, 'web/nava-config.php'), `<?php return ['token' => '${token}', 'base' => '${join(dir, 'data')}'];`);
  server = spawn('php', ['-S', '127.0.0.1:0', '-t', join(dir, 'web')], { stdio: ['ignore', 'ignore', 'pipe'] });
  const [banner] = await once(server.stderr!, 'data');
  const port = String(banner).match(/127\.0\.0\.1:(\d+)/)?.[1];
  if (!port) throw new Error('The temporary PHP server failed to start.');
  server.stderr!.resume();
  url = `http://127.0.0.1:${port}/nava.php`;
  expect(await (await fetch(url)).json()).toMatchObject({ service: 'nava' });
});

afterAll(() => {
  server?.kill();
  rmSync(dir, { recursive: true, force: true });
});

/** A device: its own IndexedDB and fresh module state. */
async function device() {
  vi.resetModules();
  // Dexie (a shared dependency) captures the factory: give each device its own.
  Dexie.dependencies.indexedDB = new IDBFactory();
  Dexie.dependencies.IDBKeyRange = IDBKeyRange;
  const dbm = await import('../../src/lib/db');
  const rx = await import('../../src/lib/receiver');
  await dbm.setKv('receiver', { url, token });
  return { ...dbm, ...rx };
}

async function scrobble(key: string, title: string, start: number) {
  const s = JSON.parse(JSON.stringify(song));
  s.parsed.track = title;
  s.metadata.startTimestamp = start;
  const res = await fetch(`${url}?k=${key}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventName: 'scrobble', time: Date.now(), data: { song: s, songs: [s] } }) });
  expect(res.status).toBe(200);
}

describe('sync with the receiver', () => {
  it('pushes, pulls, converges, and restores a fresh device', async () => {
    const phone = await device();
    const key = new URL(await phone.webhookUrl({ url, token })).searchParams.get('k')!;
    await scrobble(key, 'Bidad', 1765190000);
    await scrobble(key, 'Bidad', 1765190000); // the same scrobble sent twice
    await phone.record({ type: 'love', track: { artist: 'Shajarian', title: 'Bidad' } });

    const r1 = await phone.sync();
    expect(r1).toMatchObject({ pushed: 1, refused: 0, pulledEvents: 0, pulledWs: 2 });
    expect(await phone.db.events.where('pushed').equals(0).count()).toBe(0);

    // A second sync changes nothing.
    const r2 = await phone.sync();
    expect(r2).toMatchObject({ pushed: 0, pulledEvents: 0, pulledWs: 0 });

    // The Mac adds its own, offline first, then syncs: both devices end up with both events.
    const phoneDb = phone.db;
    const mac = await device();
    await mac.record({ type: 'dismiss', key: 'repeat:x' });
    const r3 = await mac.sync();
    expect(r3).toMatchObject({ pushed: 1, pulledEvents: 1, pulledWs: 2 });
    expect((await mac.db.events.toArray()).map((e) => e.type).sort()).toEqual(['dismiss', 'love']);

    // Back on the phone: the Mac's event arrives.
    const ids = async (d: typeof phoneDb) => (await d.events.toArray()).map((e) => e.id).sort();
    const pulled = await phone.sync();
    expect(pulled.pulledEvents).toBe(1);
    expect(await ids(phoneDb)).toEqual(await ids(mac.db));

    // A wiped device restores everything.
    const fresh = await device();
    await fresh.sync();
    expect(await ids(fresh.db)).toEqual(await ids(mac.db));
    expect(await fresh.db.ws.count()).toBe(2);
  });

  it('keeps an event the receiver refuses, marked, instead of retrying it for ever', async () => {
    const d = await device();
    await d.db.events.add({ id: 'x', v: 1, at: Date.now(), type: 'moment', note: 'n'.repeat(40_000), pushed: 0 } as never);
    const r = await d.sync();
    expect(r.refused).toBe(1);
    expect(await d.db.events.get('x')).toMatchObject({ pushed: 2, refused: 'too large' });
  });

  it('says plainly when the token is wrong or the NAS is unreachable', async () => {
    const d = await device();
    await d.setKv('receiver', { url, token: 'wrongwrongwrongwrong' });
    await expect(d.sync()).rejects.toThrow('refused the token');
    await d.setKv('receiver', { url: 'http://127.0.0.1:1/nava.php', token });
    await expect(d.sync()).rejects.toThrow("Couldn't reach the NAS");
  });
});

it('keeps unacknowledged changes, reports unreadable rows and refuses stalled cursors', async () => {
  const d = await device();
  const e = await d.record({ type: 'love', track: { artist: 'A', title: 'B' } });
  const reply = (data: object) => new Response(JSON.stringify({ ok: true, ...data }));
  const request = vi.spyOn(globalThis, 'fetch');
  try {
    request.mockResolvedValueOnce(reply({ accepted: ['unknown'], rejected: [] }));
    await expect(d.sync()).rejects.toThrow('acknowledge');
    expect((await d.db.events.get(e.id))?.pushed).toBe(0);
    request.mockResolvedValueOnce(reply({ accepted: [e.id], rejected: [] }))
      .mockResolvedValueOnce(reply({ items: [{ e: null }], more: true, next: '2026-12:6', skipped: 2 }))
      .mockResolvedValueOnce(reply({ items: [], more: true, next: '2026-12:6', skipped: 0 }));
    await expect(d.sync()).rejects.toThrow('stalled');
    expect(await d.getKv('skipped:app', 0)).toBe(3);
    expect(await d.getKv('cursor:app', '')).toBe('2026-12:6');
    expect(await d.getKv('lastSync', null)).toBeNull();
    expect(request.mock.calls[0][1]).toMatchObject({ redirect: 'error', credentials: 'omit' });
  } finally { request.mockRestore(); }
});

it('round-trips an export into a separate device, without credentials or duplicates', async () => {
  const a = await device();
  const file = await import('../../src/lib/backup');
  await a.record({ type: 'love', track: { artist: 'الف', title: 'ب' } });
  await a.db.ws.add({ id: 'x', t: Date.now(), body: { eventName: 'scrobble' } });
  const text = await (await file.exportAll()).text();
  expect(text).not.toContain(token);
  const b = await device();
  const backup = await import('../../src/lib/backup');
  expect(await backup.importExport(text)).toEqual({ events: 1, ws: 1, rejected: [] });
  expect(await backup.importExport(text)).toEqual({ events: 0, ws: 0, rejected: [] });
  expect(await b.db.events.where('pushed').equals(0).count()).toBe(1);
});
