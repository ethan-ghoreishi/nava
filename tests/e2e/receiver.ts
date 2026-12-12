// A stand-in for nas/nava.php inside the browser tests (the real one is tested in tests/php and
// tests/unit/sync.test.ts). Same protocol: health, ws/app logs with cursors, push, now playing.
import type { Page } from '@playwright/test';
import song from '../fixtures/ws-song.json' with { type: 'json' };

export const RECEIVER = 'https://ds220plus.taild1d1f7.ts.net/nava/nava.php';
export const TOKEN = 'e2etokenabcdefghjkmnpqrs';

export interface FakeReceiver {
  ws: { t: number; b: unknown }[];
  app: { t: number; e: { id: string } & Record<string, unknown> }[];
  now: unknown;
}

export function scrobble(artist: string, title: string, at: number, extra: Record<string, unknown> = {}) {
  const s = JSON.parse(JSON.stringify(song));
  Object.assign(s.parsed, { artist, track: title, originUrl: null, trackArt: null, ...extra });
  s.metadata.startTimestamp = Math.floor(at / 1000);
  return { t: at, b: { eventName: 'scrobble', time: at, data: { song: s, songs: [s] } } };
}

export function nowPlaying(artist: string, title: string, at: number) {
  const s = JSON.parse(JSON.stringify(song));
  Object.assign(s.parsed, { artist, track: title, originUrl: null, trackArt: null });
  s.metadata.startTimestamp = Math.floor(at / 1000);
  return { v: 1, t: at, b: { eventName: 'nowplaying', time: at, data: { song: s } } };
}

export async function fakeReceiver(page: Page, state: FakeReceiver = { ws: [], app: [], now: null }, at = RECEIVER): Promise<FakeReceiver> {
  await page.route(`${at}**`, async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const headers = { 'access-control-allow-origin': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...headers, 'access-control-allow-headers': 'Content-Type, X-Nava-Token', 'access-control-allow-methods': 'GET, POST, OPTIONS' } });
    const authed = req.headers()['x-nava-token'] === TOKEN;
    const reply = (json: unknown) => route.fulfill({ status: 200, headers, json });
    if (!u.searchParams.has('log') && !u.searchParams.has('now')) {
      return reply({ ok: true, service: 'nava', version: 1, tokenSet: true, writable: true, openBasedir: '', ...(authed ? { authed: true, last: { ws: null, np: null, app: null } } : {}) });
    }
    if (!authed) return reply({ ok: false, error: 'bad token' });
    if (u.searchParams.has('now')) return reply({ ok: true, now: state.now });
    const log = u.searchParams.get('log') as 'ws' | 'app';
    if (req.method() === 'POST') {
      const { events } = req.postDataJSON() as { events: FakeReceiver['app'][number]['e'][] };
      for (const e of events) state.app.push({ t: Date.now(), e });
      return reply({ ok: true, accepted: events.map((e) => e.id), rejected: [] });
    }
    const from = Number((u.searchParams.get('from') || '2026-01:0').split(':')[1]);
    const rows = state[log].slice(from).map((r, i) => ({ id: `2026-01:${from + i}`, v: 1, ...r }));
    return reply({ ok: true, items: rows, next: `2026-01:${state[log].length}`, more: false, skipped: 0 });
  });
  return state;
}

/** Connect Nava to the fake receiver through Settings, as a person would. */
export async function connect(page: Page) {
  await page.goto('#/settings');
  await page.getByLabel('Token (from nava-config.php on the NAS)').fill(TOKEN);
  await page.getByRole('button', { name: 'Save and test' }).click();
  await page.getByText('Connected. The receiver can store your listening.').waitFor();
}
