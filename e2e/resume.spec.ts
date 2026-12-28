import { expect, test } from '@playwright/test';
import { draftOnePick, openApp, playFullDraft, spinAndWait } from './helpers';

test.describe('unfinished drafts', () => {
  test('a Classic draft survives a refresh and can be finished', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('mode-classic').click();
    await spinAndWait(page);
    await draftOnePick(page);
    await spinAndWait(page);
    const spin = await page.getByTestId('spin-result').innerText();

    await page.reload();
    await expect(page.getByTestId('resume-card-open')).toContainText('Round 2 of 9');
    await page.getByTestId('resume-open').click();
    await expect(page.getByTestId('spin-result')).toHaveText(spin);
    await expect(page.locator('[data-testid^="slot-"][data-filled="true"]')).toHaveCount(1);

    await draftOnePick(page);
    await playFullDraft(page, 7);
    await page.getByTestId('result-home').click();
    await expect(page.getByTestId('resume-card-open')).toHaveCount(0);
  });

  test('a saved draft can be discarded', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('mode-classic').click();
    await spinAndWait(page);
    await page.getByTestId('quit').click();
    await page.getByTestId('discard-open').click();
    await expect(page.getByTestId('resume-card-open')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('home')).toBeVisible();
    await expect(page.getByTestId('resume-card-open')).toHaveCount(0);
  });

  test('a refresh does not hand out a second Daily', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('mode-daily').click();
    await spinAndWait(page);
    await draftOnePick(page);

    await page.reload();
    await expect(page.getByTestId('mode-daily')).toContainText('round 2 of 9');
    await page.getByTestId('mode-daily').click();
    await expect(page.getByTestId('round-meta')).toContainText('Round 2 of 9');
    await expect(page.locator('[data-testid^="slot-"][data-filled="true"]')).toHaveCount(1);
  });
});

test('a Daily left unfinished at midnight UTC can still be finished', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-02T23:50:00Z'));
  await openApp(page);
  await page.getByTestId('mode-daily').click();
  await spinAndWait(page);
  await draftOnePick(page);

  await page.clock.setFixedTime(new Date('2026-05-03T00:10:00Z'));
  await page.reload();
  await expect(page.getByTestId('resume-card-daily')).toContainText('Round 2 of 9');
  await page.getByTestId('resume-daily').click();
  await expect(page.getByTestId('round-meta')).toContainText('Round 2 of 9');
});

test.describe('Daily posting', () => {
  test('shows the result at once and sends the score when the board comes back', async ({
    page,
  }) => {
    let up = false;
    await page.route('**/api/daily*', (route) =>
      up
        ? route.fulfill({ json: { ok: true, rank: 4, entries: [] } })
        : route.abort('internetdisconnected'),
    );
    await openApp(page);
    await page.getByTestId('mode-daily').click();
    await playFullDraft(page);
    await expect(page.getByTestId('board-status')).toContainText('saved here');

    up = true;
    await page.getByTestId('board-retry').click();
    await expect(page.getByTestId('result')).toContainText('Global daily rank: #4');
    await expect(page.getByTestId('board-status')).toHaveCount(0);
  });

  test('updates the result when the connection returns by itself', async ({ page }) => {
    let up = false;
    await page.route('**/api/daily*', (route) =>
      up ? route.fulfill({ json: { ok: true, rank: 2 } }) : route.abort('internetdisconnected'),
    );
    await openApp(page);
    await page.getByTestId('mode-daily').click();
    await playFullDraft(page);
    await expect(page.getByTestId('board-retry')).toBeVisible();

    up = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByTestId('result')).toContainText('Global daily rank: #2');
  });
});

test.describe('hindsight', () => {
  test('names the best nine in Classic but only its record in Challenge', async ({ page }) => {
    await openApp(page);
    await page.getByTestId('mode-classic').click();
    await playFullDraft(page);
    // The helper always drafts the last name listed, so better was available.
    await expect(page.getByTestId('hindsight-record')).toBeVisible();
    await expect(page.getByTestId('hindsight-list').locator('li')).toHaveCount(9);

    await page.getByTestId('result-home').click();
    await page.getByTestId('challenge-new').click();
    await playFullDraft(page);
    await expect(page.getByTestId('hindsight-record')).toBeVisible();
    await expect(page.getByTestId('hindsight-list')).toHaveCount(0);
  });
});
