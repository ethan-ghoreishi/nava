import { test, expect } from '@playwright/test';
import { connect, fakeReceiver, RECEIVER, scrobble, TOKEN } from './receiver';
import apple from '../fixtures/apple-search.json' with { type: 'json' };

test('the first listen can be marked in one tap, with separate enjoyment and admiration', async ({ page }) => {
  const rx = await fakeReceiver(page, { ws: [scrobble('Lotfi', 'Dashti', Date.now() - 3600_000)], app: [], now: null });
  await connect(page);
  await page.goto('#/library');
  await page.getByRole('link', { name: 'Dashti' }).click();
  await page.getByRole('link', { name: 'Describe a moment' }).click();
  await expect(page.getByText(/First captured/)).toHaveCount(0);
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await page.getByRole('group', { name: 'Did I enjoy it?' }).getByText('Yes').click();
  await expect(save).toBeInViewport();
  await page.getByRole('button', { name: 'not really' }).click();
  await save.click();
  await expect(page.getByText(/without admiring it/)).toBeVisible();
  await expect.poll(() => rx.app.length).toBe(2);
  await page.goto('#/lab');
  await expect(page.getByRole('region', { name: 'Listen again' }).getByText('Dashti')).toBeVisible();
  await expect(page.getByText(/Which few seconds/)).toBeVisible();
  await expect(page.getByText('0 of 0')).toHaveCount(0);
  await page.goto('#/library');
  await page.getByRole('link', { name: 'Dashti' }).click();
  await page.getByRole('link', { name: 'Describe a moment' }).click();
  await page.getByText('Mixed', { exact: true }).click();
  await page.getByRole('group', { name: 'What put me off?' }).getByText('the voice').click();
  await save.click();
  await expect(page.getByText(/as a distraction/)).toBeVisible();
  await expect(page.getByText('Enjoyed it · yes')).toBeVisible();
  await expect.poll(() => rx.app.length).toBe(3);
  expect(rx.app[2].e).toMatchObject({ resists: ['voice'], enjoyment: 'mixed' });
});

test('public links load one player on demand, without claiming a play', async ({ page }) => {
  const rx = await fakeReceiver(page, { ws: [scrobble('Forss', 'Flickermood', Date.now() - 3600_000)], app: [], now: null });
  const frames: string[] = [];
  await page.route(/w\.soundcloud\.com|www\.youtube-nocookie\.com|open\.spotify\.com/, async (r) => {
    frames.push(r.request().url());
    await r.fulfill({ contentType: 'text/html', body: '<p>Provider</p>' });
  });
  await connect(page);
  await page.goto('#/library');
  await page.getByRole('link', { name: 'Flickermood' }).click();
  await expect(page.getByRole('heading', { name: 'Flickermood' })).toBeVisible();
  for (const [link, provider] of [
    ['https://soundcloud.com/forss/flickermood?utm_source=test', 'SoundCloud'],
    ['https://youtu.be/dQw4w9WgXcQ', 'YouTube'],
    ['https://open.spotify.com/track/0Lr4kGOYn9l83EjuK6cZFQ?si=test', 'Spotify'],
  ]) {
    const input = page.getByLabel('Recording link');
    if (!(await input.isVisible())) await page.getByText('Change player link').click();
    await input.fill(link);
    await page.getByRole('button', { name: 'Link recording' }).click();
    const open = page.getByRole('button', { name: 'Open ' + provider + ' player for Flickermood' });
    await expect(open).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
    await open.click();
    await expect(page.frameLocator('iframe').getByText('Provider')).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(1);
    await page.getByRole('button', { name: 'Close player' }).click();
  }
  expect(frames).toHaveLength(3);
  expect(frames.join()).not.toContain('test');
  await expect.poll(() => rx.app.length).toBe(3);
  expect(rx.app.every((item) => item.e.type === 'link')).toBe(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open Spotify player for Flickermood' })).toBeVisible();
});

test('a catalogue preview survives navigation and keeps its Explore origin after a later save', async ({ page }) => {
  await fakeReceiver(page);
  const picks = { results: [{ ...apple.results[0], trackId: 1244418611 }] };
  await page.route(/itunes\.apple\.com/, (r) => r.fulfill({ json: r.request().url().includes('/lookup') ? picks : apple, headers: { 'access-control-allow-origin': '*' } }));
  await page.route(/embed\.music\.apple\.com/, (r) => r.fulfill({ contentType: 'text/html', body: '<p>Apple</p>' }));
  await page.goto('#/explore');
  await page.getByRole('button', { name: 'Open Apple Music player for Dashti' }).first().click();
  await expect(page.frameLocator('iframe').getByText('Apple')).toBeVisible();
  await page.getByRole('link', { name: 'Find a song' }).click();
  await page.getByRole('searchbox').fill('Dashti');
  await page.getByRole('button', { name: 'Search' }).click();
  await page.getByRole('button', { name: 'Add Dashti' }).first().click();
  await expect(page.locator('iframe')).toHaveCount(1);
  await page.getByRole('button', { name: /^joyful/ }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible();
  await page.goto('#/lab');
  await expect(page.getByText(/Left out 1 track/)).toBeVisible();
  await page.goto('#/explore');
  await page.getByRole('region', { name: 'Further afield' }).getByRole('button', { name: 'Try another direction' }).click();
  await expect(page.getByText('A turn in the tune')).toBeVisible();
});

test('mistyped tokens and other destinations leave working sync intact', async ({ page }) => {
  await fakeReceiver(page);
  await connect(page);
  const before = await page.getByLabel('Webhook URL').inputValue();
  await page.getByRole('button', { name: 'Change' }).click();
  await page.getByLabel('NAS receiver address').fill('https://itunes.apple.com/nava/nava.php');
  await page.getByRole('button', { name: 'Save and test' }).click();
  await expect(page.getByText(/Use the HTTPS Nava/)).toBeVisible();
  await page.getByLabel('NAS receiver address').fill(RECEIVER);
  await page.getByLabel('Token (from nava-config.php on the NAS)').fill(TOKEN + 'x');
  await page.getByRole('button', { name: 'Save and test' }).click();
  await expect(page.getByText('The NAS refused this token.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Webhook URL')).toHaveValue(before);
});

test('a capture without a URL can preview a title match without inventing a play or a moment', async ({ page }) => {
  const ws = [scrobble('Abdolvahab Shahidi', 'Dashti', Date.now() - 40000), scrobble('Other', 'Dashti', Date.now() - 20000)];
  const rx = await fakeReceiver(page, { ws, app: [], now: null });
  let requests = 0;
  await page.route(/itunes\.apple\.com/, (r) => {
    requests++;
    return r.fulfill({ json: apple, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route(/embed\.music\.apple\.com/, (r) => r.fulfill({ contentType: 'text/html', body: '<p>Apple</p>' }));
  await connect(page);
  await page.goto('#/');
  const find = page.getByRole('button', { name: 'Find Apple Music player for Dashti' });
  await expect(find).toHaveCount(2);
  expect(requests).toBe(0);
  await find.first().click();
  await expect(page.getByText(/No matching Apple preview/)).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  await find.last().click();
  await expect(page.getByText(/recording may differ/)).toBeVisible();
  await expect(page.frameLocator('iframe').getByText('Apple')).toBeVisible();
  await page.getByRole('button', { name: 'Close player' }).click();
  await page.getByRole('link', { name: 'Dashti' }).last().click();
  await page.getByRole('link', { name: 'Describe a moment' }).click();
  await page.getByRole('button', { name: 'not really' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => rx.app.map((r) => r.e.type)).toEqual(['admire']);
});
