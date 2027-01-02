import { expect, test } from '@playwright/test';
import { openApp, playFullDraft } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/daily*', (route) =>
    route.fulfill({ json: { ok: true, rank: 1, entries: [] } }),
  );
});

test('a Daily has a House score to beat, and the result and career settle it', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('mode-daily').click();
  const target = await page.getByTestId('house-target').innerText();
  await playFullDraft(page);
  await expect(page.getByTestId('house-record')).toHaveText(target);
  await expect(page.getByTestId('house-verdict')).toContainText('House');
  await page.getByText('See the House’s nine').click();
  await expect(page.getByTestId('house').locator('li')).toHaveCount(9);

  await page.getByRole('button', { name: 'Career' }).click();
  await expect(page.getByTestId('career-house')).toContainText('Dailies against the House');
});

test('an empty Daily board still shows the House', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('nav-leaderboard').click();
  await expect(page.getByTestId('house-line')).toContainText('The House went');
});

test('a missed Daily can be replayed without giving its House picks away', async ({ page }) => {
  await openApp(page);
  await page.getByTestId('nav-career').click();
  const first = page.getByTestId('past-dailies').getByRole('button').first();
  await first.click();
  await expect(page.getByTestId('challenge-code')).toBeVisible();
  await playFullDraft(page);
  await expect(page.getByTestId('house-verdict')).toBeVisible();
  await expect(page.getByText('See the House’s nine')).toHaveCount(0);

  await page.getByRole('button', { name: 'Career' }).click();
  await expect(first).toContainText('best');
  await expect(page.getByTestId('career-streak')).toHaveText('0');
});
