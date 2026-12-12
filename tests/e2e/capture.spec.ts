import { test, expect } from '@playwright/test';
import { connect, fakeReceiver, nowPlaying, scrobble, TOKEN } from './receiver';

const DAY = 86_400_000;

test('capture: connect, see the webhook URL, plays and a repeat arrive', async ({ page }) => {
  const now = Date.now();
  const rx = await fakeReceiver(page, {
    ws: [scrobble('Lotfi', 'Dashti', now - 3 * DAY), scrobble('Lotfi', 'Dashti', now - 2 * DAY), scrobble('Lotfi', 'Dashti', now - DAY), scrobble('Kalhor', 'Gallop', now - DAY)],
    app: [],
    now: nowPlaying('Shajarian', 'Bidad', now - 60_000),
  });

  await page.goto('');
  await expect(page.getByRole('heading', { name: 'Set up capture' })).toBeVisible();

  await connect(page);
  await expect(page.getByLabel('Webhook URL')).toHaveValue(/nava\.php\?k=[0-9a-f]{24}$/);

  await page.getByRole('link', { name: 'Now' }).first().click();
  await expect(page.getByText('Playing now')).toBeVisible();
  await expect(page.getByText('Bidad')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bidad' })).toHaveCount(0);
  // Three plays in a week: a moment waiting to be described.
  await expect(page.getByRole('region', { name: 'Moments' }).getByText('Played three times in a week')).toBeVisible();

  // ♥ from Nava reaches the NAS on the next sync.
  await page.getByRole('button', { name: 'This moved me' }).click();
  await expect(page.getByRole('button', { name: 'Marked as moving' })).toBeDisabled();
  await expect.poll(() => rx.app.length).toBe(1);
});

test('every page fits a phone, with no score-keeping or guilt copy', async ({ page }) => {
  await fakeReceiver(page);
  await page.route(/itunes\.apple\.com/, (r) => r.fulfill({ json: { results: [] }, headers: { 'access-control-allow-origin': '*' } }));
  for (const path of ['', '#/library', '#/lab', '#/explore', '#/seed', '#/settings']) {
    await page.goto(path);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.locator('body').innerText()).not.toMatch(/streak|badge|points|\byou are\b|\byou love\b|guilt/i);
  }
});

test('a Mac on home Wi-Fi connects by the QuickConnect name (allowed by the CSP)', async ({ page }) => {
  const mac = 'https://example.direct.quickconnect.to/nava/nava.php';
  await fakeReceiver(page, undefined, mac);
  await page.goto('#/settings');
  await page.getByLabel('NAS receiver address').fill(mac);
  await page.getByLabel('Token (from nava-config.php on the NAS)').fill(TOKEN);
  await page.getByRole('button', { name: 'Save and test' }).click();
  await expect(page.getByText('Connected. The receiver can store your listening.')).toBeVisible();
  await expect(page.getByLabel('Webhook URL')).toHaveValue(/^https:\/\/example\.direct\.quickconnect\.to\/nava\/nava\.php\?k=[0-9a-f]{24}$/);
});

test('a stale status disappears when the clock moves without another webhook', async ({ page }) => {
  const start = new Date(2026, 10, 30, 23, 58);
  await page.clock.install({ time: start });
  await fakeReceiver(page, { ws: [], app: [], now: nowPlaying('Shajarian', 'Bidad', start.getTime()) });
  await connect(page);
  await page.goto('#/');
  await expect(page.getByText('Playing now')).toBeVisible();
  await page.clock.fastForward('02:00:00');
  await expect(page.getByText('Playing now')).toHaveCount(0);
});
