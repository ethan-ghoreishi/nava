import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });
test('the installed shell opens offline with its own local changes', async ({ page, context }) => {
  await page.goto('');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.goto('#/settings');
  await page.locator('input[type=file]').setInputFiles({
    name: 'nava.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ app: 'nava', format: 1, ws: [], events: [
      { v: 1, id: 'a', at: Date.now(), type: 'seed', track: { artist: 'Test', title: 'Offline song' } },
    ] })),
  });
  await expect(page.getByText(/Added 0 play records and 1 event/)).toBeVisible();
  await page.goto('#/library');
  await expect(page.getByText('Offline song')).toBeVisible();
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Offline song')).toBeVisible();
  await page.getByRole('link', { name: 'Offline song' }).click();
  await page.getByRole('link', { name: 'Describe a moment' }).click();
  await page.getByLabel('In your own words').fill('شنیدن');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('link', { name: 'Offline song' }).click();
  await page.reload();
  await expect(page.getByText('“شنیدن”')).toBeVisible();
});
