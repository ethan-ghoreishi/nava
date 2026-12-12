import { test, expect } from '@playwright/test';
import apple from '../fixtures/apple-search.json' with { type: 'json' };
import { connect, fakeReceiver } from './receiver';

const T0 = Date.now() - 30 * 86_400_000;
let n = 0;
const ev = (e: Record<string, unknown>, at = T0) => ({ t: at, e: { id: `dev2-${n++}`, v: 1, at, ...e } });
const moment = (artist: string, title: string, felt: string[], pulls: string[], at: number) =>
  ev({ type: 'moment', moment: `m${n++}`, track: { artist, title }, trigger: 'chosen', felt, pulls }, at);

test('Lab: counts, a noticed stand-out with its chance line, questions as counts', async ({ page }) => {
  const app = [
    ev({ type: 'artist', artist: 'محمدرضا شجریان', persian: true }),
    ...Array.from({ length: 5 }, (_, i) => moment('محمدرضا شجریان', `آواز ${i}`, ['longing'], ['voice'], T0 + i * 1000)),
    ...Array.from({ length: 5 }, (_, i) => moment(`Band ${i}`, `Song ${i}`, ['joyful'], ['rhythm'], T0 + i * 1000)),
    ...Array.from({ length: 5 }, (_, i) => ev({ type: 'artist', artist: `Band ${i}`, persian: false })),
  ];
  await fakeReceiver(page, { ws: [], app, now: null });
  await connect(page);
  await page.goto('#/lab');
  await expect(page.getByText('In what you\'ve described so far: 10 tracks')).toBeVisible();
  await expect(page.getByRole('row', { name: /longing 5 of 5 0 of 5 5 of 10/ })).toBeVisible();
  await expect(page.getByText('“longing” comes up more in the Persian tracks you described: 5 of 5, against 0 of 5 other.')).toBeVisible();
  await expect(page.getByText('Noticed').first()).toBeVisible();
  await expect(page.getByText(/about 1 in 20 such comparisons can pass by chance alone/)).toBeVisible();
  await expect(page.getByText('Counts only. A track can support more than one answer.').first()).toBeVisible();
  // Never "you are…".
  expect(await page.locator('main').innerText()).not.toMatch(/\byou are\b|\byou love\b|guilt/i);

  await page.getByRole('button', { name: 'Not me' }).first().click();
  await expect(page.getByText('1 stand-out hidden as “not me”.')).toBeVisible();
});

test('Explore: threads from your seeds, a verdict, and to hear in full', async ({ page }) => {
  await page.route(/itunes\.apple\.com\/(search|lookup)/, (r) => r.fulfill({ json: r.request().url().includes('Cape') ? { results: [] } : apple, headers: { 'access-control-allow-origin': '*' } }));
  await page.route(/mzstatic\.com/, (r) => r.fulfill({ status: 404 }));
  await fakeReceiver(page, { ws: [], app: [ev({ type: 'moment', moment: 'm1', trigger: 'chosen', felt: [], pulls: [], dastgah: 'dashti', track: { artist: 'Abdolvahab Shahidi', title: 'Dashti' } })], now: null });
  await connect(page);
  await page.goto('#/explore');
  await expect(page.getByRole('heading', { name: 'Search for Dashti · دشتی' })).toBeVisible();
  await expect(page.getByText('Because you placed 1 of your tracks in Dashti.')).toBeVisible();
  const mode = page.getByRole('region', { name: 'Search for Dashti · دشتی' });
  // The seed itself is known, so only Apollo's Dashti is suggested.
  await expect(mode.getByRole('button', { name: /^Keep/ })).toHaveCount(1);
  await mode.getByRole('button', { name: 'Keep Dashti' }).click();
  await expect(page.getByText('To hear in full (1)')).toBeVisible();
  await expect(mode.getByText('kept 1 of 1')).toBeVisible();
  await page.getByText('To hear in full (1)').click();
  await expect(page.getByRole('link', { name: 'Spotify' })).toBeVisible();
  await page.getByRole('button', { name: 'Put away' }).click();
  await expect(page.getByText('To hear in full (1)')).toHaveCount(0);
});
