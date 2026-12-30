import { expect, test } from '@playwright/test';
import { draftOnePick, openApp, playFullDraft, spinAndWait } from './helpers';

test.describe('accessibility shell, live regions, and ARIA states', () => {
  test('screen transitions update document.title, move focus to main, announce screen, and expose one h1', async ({
    page,
  }) => {
    await openApp(page);

    // Home initial state: title set, one h1, focus not stolen to #main on initial load
    await expect(page).toHaveTitle('162-0 — Chase a Perfect MLB Season');
    await expect(page.locator('h1')).toHaveCount(1);
    const initialFocusedId = await page.evaluate(() => document.activeElement?.id ?? '');
    expect(initialFocusedId).not.toBe('main');

    // Home setup headings are wrapped in semantic h2 elements
    await expect(page.locator('h2 button[data-testid="mode-franchise"]')).toHaveCount(1);
    await expect(page.locator('h2 button[data-testid="mode-eralock"]')).toHaveCount(1);

    // Navigate to How to play
    await page.getByTestId('nav-how').click();
    await expect(page.getByTestId('how')).toBeVisible();
    await expect(page).toHaveTitle('How to Play — 162-0');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText(/How to play 162-0/i);
    await expect(page.locator('#main')).toBeFocused();
    await expect(page.getByTestId('screen-announcer')).toHaveText('How to play 162-0');

    // Navigate back Home, then Leaderboards
    await page.getByTestId('nav-home').click();
    await expect(page).toHaveTitle('162-0 — Chase a Perfect MLB Season');
    await expect(page.locator('#main')).toBeFocused();

    await page.getByTestId('nav-leaderboard').click();
    await expect(page.getByTestId('leaderboard')).toBeVisible();
    await expect(page).toHaveTitle('Leaderboards — 162-0');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('#main')).toBeFocused();

    // Navigate to Career
    await page.getByTestId('nav-home').click();
    await page.getByTestId('nav-career').click();
    await expect(page.getByTestId('career')).toBeVisible();
    await expect(page).toHaveTitle('Career — 162-0');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('#main')).toBeFocused();

    // Navigate to Encyclopedia
    await page.getByTestId('nav-home').click();
    await page.getByTestId('nav-encyclopedia').click();
    await expect(page.getByTestId('encyclopedia')).toBeVisible();
    await expect(page).toHaveTitle('Encyclopedia — 162-0');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('#main')).toBeFocused();
  });

  test('invalid inputs in Home and DisplayNameField set aria-invalid, aria-describedby, and role="alert"', async ({
    page,
  }) => {
    await openApp(page);

    // Invalid challenge code
    const challengeInput = page.getByTestId('challenge-input');
    await challengeInput.fill('A');
    await page.getByTestId('challenge-join').click();
    await expect(challengeInput).toHaveAttribute('aria-invalid', 'true');
    const challengeErrorId = await challengeInput.getAttribute('aria-describedby');
    expect(challengeErrorId).toBeTruthy();
    const challengeAlert = page.locator(`[role="alert"] [id="${challengeErrorId}"]`);
    await expect(challengeAlert).toContainText('valid challenge code');

    // Invalid display name
    const nameInput = page.getByTestId('display-name-input');
    await nameInput.fill('!');
    await page.getByTestId('display-name').getByRole('button', { name: 'Save' }).click();
    await expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    const nameErrorId = await nameInput.getAttribute('aria-describedby');
    expect(nameErrorId).toBeTruthy();
    const nameAlert = page.locator(`[role="alert"] [id="${nameErrorId}"]`);
    await expect(nameAlert).toContainText('2–20');

    // Valid display name announces via role="status"
    await nameInput.fill('Babe Ruth');
    await page.getByTestId('display-name').getByRole('button', { name: 'Save' }).click();
    await expect(nameInput).not.toHaveAttribute('aria-invalid', 'true');
    await expect(
      page.getByTestId('display-name').locator('[role="status"]'),
    ).toContainText('Name saved on this device.');
  });

  test('Leaderboard tabs expose tablist/tab/tabpanel semantics and keyboard navigation', async ({
    page,
  }) => {
    await page.route('**/api/daily*', (route) => route.fulfill({ json: { entries: [] } }));
    await openApp(page);
    await page.getByTestId('nav-leaderboard').click();

    const tablist = page.getByRole('tablist');
    await expect(tablist).toBeVisible();

    const dailyTab = page.getByRole('tab', { name: 'Daily global' });
    const yesterdayTab = page.getByRole('tab', { name: 'Yesterday' });
    const classicTab = page.getByRole('tab', { name: 'Local Classic' });

    await expect(dailyTab).toHaveAttribute('aria-selected', 'true');
    await expect(yesterdayTab).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByRole('tabpanel')).toBeVisible();

    await dailyTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(yesterdayTab).toBeFocused();
    await expect(yesterdayTab).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('ArrowRight');
    await expect(classicTab).toBeFocused();
    await expect(classicTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel')).toContainText('Classic only');

    await page.keyboard.press('ArrowLeft');
    await expect(yesterdayTab).toBeFocused();
    await expect(yesterdayTab).toHaveAttribute('aria-selected', 'true');
  });

  test('Draft PlayerPicker ARIA states, Result h1, and ShareCard canvas role="img"', async ({
    page,
  }) => {
    await openApp(page);
    await page.getByTestId('mode-classic').click();
    await expect(page.getByTestId('draft')).toBeVisible();
    await expect(page).toHaveTitle('Classic Draft — 162-0');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText('Classic');

    await spinAndWait(page);

    // Position filter chips expose aria-pressed
    const posFilter = page.getByTestId('pos-filter');
    if (await posFilter.isVisible()) {
      const allChip = posFilter.getByRole('button', { name: 'All fits' });
      await expect(allChip).toHaveAttribute('aria-pressed', 'true');
      const secondChip = posFilter.locator('button').nth(1);
      await secondChip.click();
      await expect(secondChip).toHaveAttribute('aria-pressed', 'true');
      await expect(allChip).toHaveAttribute('aria-pressed', 'false');
      await allChip.click();
    }

    // Draft buttons include player name and position in accessible name
    const firstDraftBtn = page
      .locator('[data-testid="player-list"] [data-testid^="draft-"]')
      .first();
    const draftLabel = await firstDraftBtn.getAttribute('aria-label');
    expect(draftLabel).toMatch(/^Draft .+ to (C|1B|2B|3B|SS|LF|CF|RF|SP)$/);

    // Draft one pick and finish full draft to inspect Result + ShareCard
    await draftOnePick(page);
    await playFullDraft(page, 8);

    await expect(page).toHaveTitle('Final Record — 162-0');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText('Final record');
    await expect(page.locator('#main')).toBeFocused();

    // ShareCard generic div has no aria-label; canvas has role="img" + descriptive aria-label
    await expect(page.locator('#share-card-preview')).not.toHaveAttribute('aria-label', /.+/);
    const canvas = page.locator('#share-card-preview canvas');
    await expect(canvas).toHaveAttribute('role', 'img');
    const canvasLabel = await canvas.getAttribute('aria-label');
    expect(canvasLabel).toMatch(/162-0 share card: \d+-\d+ record, .+, Classic/);
  });
});
