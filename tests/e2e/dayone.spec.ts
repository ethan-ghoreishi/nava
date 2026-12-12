import { test, expect, type Page } from '@playwright/test';
import apple from '../fixtures/apple-search.json' with { type: 'json' };
import sc from '../fixtures/oembed-soundcloud.json' with { type: 'json' };
import { fakeReceiver, scrobble, connect } from './receiver';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function stubCatalogue(page: Page) {
  await page.route(/itunes\.apple\.com\/search/, (r) => {
    expect(new URL(r.request().url()).searchParams.has('media')).toBe(false);
    return r.fulfill({ json: apple, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route(/soundcloud\.com\/oembed/, (r) => r.fulfill({ json: { ...sc, title: 'Shajarian - Bidad by someuser', author_name: 'someuser' }, headers: { 'access-control-allow-origin': '*' } }));
  await page.route(/mzstatic\.com|sndcdn\.com/, (r) => r.fulfill({ body: PNG, contentType: 'image/png' }));
  await page.route(/audio-ssl\.itunes\.apple\.com/, (r) => r.fulfill({ status: 404 }));
}

test('day one: songs that made you, described, then echoed', async ({ page }) => {
  await stubCatalogue(page);
  await fakeReceiver(page);
  await page.goto('');
  await page.getByRole('link', { name: 'Find a song' }).click();
  await expect(page.getByRole('heading', { name: 'Songs that made you' })).toBeVisible();

  await page.getByRole('searchbox', { name: "Search Apple Music's catalogue" }).fill('dashti');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('button', { name: 'Open Apple Music player for Dashti' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Add Dashti' }).first().click();

  // The card: nothing from the past before saving.
  await expect(page.getByText('I felt')).toBeVisible();
  await expect(page.getByText('Before, you said')).toHaveCount(0);
  await page.getByRole('button', { name: /^longing/ }).click();
  await page.getByRole('button', { name: /^the voice/ }).click();
  await page.getByRole('button', { name: 'tahrir تحریر' }).click();
  await expect(page.getByText('The title or album mentions Dashti (دشتی).')).toBeVisible();
  await page.getByRole('button', { name: 'Use it' }).click();
  await page.getByLabel('In your own words').fill('Like a voice from home');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  // Back on the list; add a second, described the same way.
  await expect(page.getByRole('heading', { name: 'Your list (1)' })).toBeVisible();
  await page.getByRole('button', { name: 'Add Dashti' }).first().click();
  await page.getByRole('button', { name: /^longing/ }).click();
  await page.getByRole('button', { name: /^the voice/ }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'You described these the same way' })).toBeVisible();
  await expect(page.getByText('longing, the voice')).toBeVisible();

  // The first song's page (listed as described alike) shows what you said, and the mode.
  await page.getByRole('link', { name: 'Dashti' }).last().click();
  await expect(page.getByText('“Like a voice from home”')).toBeVisible();
  await expect(page.getByText('In Dashti')).toBeVisible();
});

test('a link heard elsewhere: checked, added as played, described', async ({ page }) => {
  await stubCatalogue(page);
  await fakeReceiver(page);
  await page.goto('');
  await page.getByLabel('SoundCloud, YouTube or Spotify link').fill('https://soundcloud.com/someuser/bidad');
  await page.getByRole('button', { name: 'Look up' }).click();
  await expect(page.getByLabel('Artist')).toHaveValue('Shajarian');
  await expect(page.getByLabel('Title')).toHaveValue('Bidad');
  await page.route(/w\.soundcloud\.com/, (r) => r.fulfill({ contentType: 'text/html', body: 'SoundCloud' }));
  await page.getByRole('button', { name: 'Open SoundCloud player for Bidad' }).click();
  await expect(page.frameLocator('iframe').getByText('SoundCloud')).toBeVisible();
  await expect(page.getByLabel('Artist')).toHaveValue('Shajarian');
  await page.getByRole('button', { name: 'Close player' }).click();
  await page.getByRole('button', { name: 'Add as played' }).click();
  await expect(page.getByText('I felt')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  // Not described: it waits in the moments inbox.
  await expect(page.getByRole('region', { name: 'Moments' }).getByText('You added it')).toBeVisible();
});

test('an inbox moment can be put away', async ({ page }) => {
  const now = Date.now();
  await fakeReceiver(page, { ws: [0, 1, 2].map((d) => scrobble('Kalhor', 'Gallop', now - (d + 1) * 86_400_000)), app: [], now: null });
  await connect(page);
  await page.goto('');
  await page.getByRole('region', { name: 'Moments' }).getByRole('link', { name: 'Gallop' }).click();
  await page.getByRole('button', { name: 'Put away' }).click();
  await expect(page.getByText('Nothing waiting.')).toBeVisible();
});
