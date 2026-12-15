import { expect, test, type Page } from '@playwright/test';
import { levelData } from './helpers/generatedLevel';

const levelOne = levelData(0);

async function startAlmostWon(page: Page) {
  const board = Array(levelOne.level.size * levelOne.level.size).fill(0);
  for (const index of levelOne.solutionCells.slice(0, -1)) board[index] = 2;
  await page.addInitScript(
    ({ seededBoard, sessionKey }) => {
      localStorage.setItem('cat-territory-progress-migrated-v3', '1');
      localStorage.setItem('cat-territory-current-level-v3', '0');
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
      localStorage.removeItem('cat-territory-achievements-v2');
      localStorage.setItem(
        sessionKey,
        JSON.stringify({
          board: seededBoard,
          history: [],
          seconds: 35,
          started: true,
          mistakes: 0,
          usedHint: false,
        }),
      );
    },
    { seededBoard: board, sessionKey: levelOne.sessionKey },
  );
  await page.goto('/');
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.locator('.board .cat-face')).toHaveCount(
    levelOne.level.size - 1,
  );
}

test('achievement unlocks stay in the header and never cover the game', async ({
  page,
}) => {
  // Inspect the 700ms announcement under a deterministic clock. A slow
  // renderer can otherwise miss the entire interval between two queries.
  await page.clock.install();
  await startAlmostWon(page);
  // The board starts its 950ms opening timer on mount. Advance the installed
  // clock before the winning move, then check that the board really opened.
  await page.clock.fastForward(1000);
  await expect(page.getByRole('grid')).not.toHaveClass(/board-assembling/);
  const now = await page.evaluate(() => Date.now());
  await page.clock.setFixedTime(now);
  await page.clock.pauseAt(now);
  await page.clock.setSystemTime(now);
  await page
    .locator(`[data-cell-index="${levelOne.solutionCells.at(-1)!}"]`)
    .click({ button: 'right' });

  await expect(page.locator('.achievement-toast')).toHaveCount(0);
  const inline = page.locator('.achievement-inline');
  await expect(inline).toBeVisible();
  await expect(inline).toContainText('New achievement');
  await expect(inline).toContainText('First Territory');

  const achievements = page.getByRole('button', {
    name: /Progress and achievements/,
  });
  await expect(achievements).toHaveAttribute(
    'aria-label',
    /3 unlocked, new achievement/,
  );
  await expect(achievements.locator('.achievement-gain')).toHaveText('+1');
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.clock.runFor(720);
  await page.clock.resume();
  await expect(page.locator('.slide-handle')).toHaveAttribute(
    'data-disabled',
    'false',
  );
  await expect(page.locator('.completion-summary')).toBeVisible();
  await expect(page.locator('.achievement-inline')).toHaveCount(0);
  await expect(achievements.locator('.achievement-gain')).toHaveText('+1');
});

test('reduced motion keeps the quiet achievement feedback readable', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startAlmostWon(page);
  await page
    .locator(`[data-cell-index="${levelOne.solutionCells.at(-1)!}"]`)
    .click({ button: 'right' });
  await expect(page.locator('.achievement-toast')).toHaveCount(0);
  await expect(page.locator('.achievement-gain')).toHaveText('+1');
  await expect(page.locator('.slide-handle')).toHaveAttribute(
    'data-disabled',
    'false',
  );
  await expect(page.locator('.completion-summary')).toBeVisible();
});

async function openProgress(page: Page, stats: Record<string, unknown>) {
  await page.addInitScript((stats) => {
    localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
    localStorage.setItem(
      'cat-territory-achievements-v2',
      JSON.stringify({ stats }),
    );
  }, stats);
  await page.goto('/');
  await page.getByRole('button', { name: /Progress and achievements/ }).click();
  const panel = page.getByRole('dialog');
  await expect(panel).toBeVisible();
  return panel;
}

test('a new player sees a first goal without empty records', async ({
  page,
}) => {
  const panel = await openProgress(page, {});
  await expect(panel.getByText('First Territory')).toBeVisible();
  await expect(panel.getByText('10 levels to House Cat')).toBeVisible();
  await expect(panel.getByText('Personal records')).toHaveCount(0);
  await expect(panel.locator('.stats-grid')).toHaveCount(0);
  const all = panel.getByRole('button', { name: 'All achievements' });
  await all.click();
  await expect(panel.getByText('Secret achievement')).toBeVisible();
  await expect(panel.getByText('Apex Cat')).toHaveCount(0);
  const back = panel.getByRole('button', { name: 'Back to progress overview' });
  await expect(back).toBeFocused();
  await back.click();
  await expect(all).toBeFocused();
});

test('rank and achievement share a single House Cat milestone', async ({
  page,
}) => {
  const panel = await openProgress(page, {
    completed: 9,
    flawless: 5,
    noHint: 7,
  });
  await expect(panel.getByText(/House Cat/)).toHaveCount(1);
  await expect(panel.getByText('1 level to House Cat')).toBeVisible();
  await expect(panel.locator('.stats-grid > div')).toHaveText([
    '9Levels won',
    '5No mistakes',
    '7No hints',
  ]);
});

test('records keep the faster time and the next goal explains when 10×10 starts', async ({
  page,
}) => {
  const panel = await openProgress(page, {
    completed: 25,
    flawless: 13,
    noHint: 9,
    fastest8: 20,
    bestBySize: { 8: 35, 9: 56 },
    fastest9: 70,
  });
  await expect(panel.getByText(/level 34/)).toBeVisible();
  await panel.getByText('Personal records').click();
  await expect(panel.getByText('0:20')).toBeVisible();
  await expect(panel.getByText('0:56')).toBeVisible();
  await expect(panel.getByText('0:35')).toHaveCount(0);
});

test('a complete collection has no pending goal or rank', async ({ page }) => {
  const panel = await openProgress(page, {
    completed: 250,
    flawless: 40,
    noHint: 50,
    tenByTen: 20,
    apexRuns: 1,
  });
  await expect(panel.getByText('Highest rank reached')).toBeVisible();
  await expect(panel.getByText('All achievements earned')).toBeVisible();
  await expect(panel.getByText('6 of 6')).toBeVisible();
  await panel.getByRole('button', { name: 'All achievements' }).click();
  await expect(panel.getByText('Apex Cat')).toBeVisible();
  await expect(panel.getByText('Secret achievement')).toHaveCount(0);
});
