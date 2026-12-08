// Sync against the real receiver (nas/nava.php under PHP's built-in server): the client and
// the NAS must agree on the protocol, and two devices must converge.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Dexie from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { spawn, execSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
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
  const port = 4800 + Math.floor(Math.random() * 300);
  server = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', join(dir, 'web')], { stdio: 'ignore', env: { ...process.env, PHP_CLI_SERVER_WORKERS: '2' } });
  url = `http://127.0.0.1:${port}/nava.php`;
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(url)).ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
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
    expect(execSync('php -v').toString()).toContain('PHP');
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
