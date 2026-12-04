import { test, expect, type Page } from '@playwright/test';
import { levelData } from './helpers/generatedLevel';

const first = levelData(0);

test.use({ reducedMotion: 'reduce' });

async function start(page: Page) {
  await page.addInitScript(
    ({ level, cacheKey }) => {
      localStorage.setItem('cat-territory-progress-migrated-v3', '1');
      localStorage.setItem('cat-territory-current-level-v3', '0');
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
      localStorage.setItem('cat-territory-auto-x-v1', 'off');
      localStorage.setItem('cat-territory-sound-enabled-v1', '0');
      localStorage.setItem(cacheKey, JSON.stringify(level));
    },
    { level: first.level, cacheKey: first.cacheKey },
  );
  await page.goto('/');
  await expect(page.getByRole('grid')).toBeVisible();
}

for (const input of ['keyboard', 'double-tap'] as const) {
  for (const delay of [0, 300, 500]) {
    test(`F01 keeps valid moves during wrong-cat feedback: ${input}, ${delay}ms`, async ({
      page,
      isMobile,
    }) => {
      await start(page);
      await page.clock.install();
      await page.clock.pauseAt(new Date(Date.now() + 100));
      for (const cell of first.solutionCells.slice(0, 2))
        await page.locator(`[data-cell-index="${cell}"]`).press('c');
      await page.clock.runFor(300);
      const wrong = first.wrongCell;
      const cell = page.locator(`[data-cell-index="${wrong}"]`);
      if (input === 'keyboard') await cell.press('c');
      else {
        if (isMobile) await cell.tap();
        else await cell.click();
        await page.clock.runFor(100);
        if (isMobile) await cell.tap();
        else await cell.click();
      }
      await expect(cell).toHaveClass(/mistake-cell/);
      await expect(cell.locator('.cat-face')).toHaveCount(1);
      if (delay) await page.clock.runFor(delay);
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      const saved = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!),
        first.sessionKey,
      );
      expect(saved.board.filter((value: number) => value === 2)).toHaveLength(
        2,
      );
      expect(saved.board[wrong]).toBe(0);
      expect(saved.history).toHaveLength(2);
      expect(saved.mistakes).toBe(1);
      await page.reload();
      await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(2);
      await expect(
        page.getByRole('img', { name: '1 of 3 mistakes' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
    });
  }
}

test('F02 transfers unsaved moves before another tab can edit', async ({
  page,
  context,
}) => {
  await start(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Play here' })).toBeVisible();
  await expect(other.getByRole('grid')).toHaveCount(0);
  // Freeze the debounce so only the handoff flush can preserve this move.
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 100));
  await page
    .locator(`[data-cell-index="${first.solutionCells[0]}"]`)
    .press('c');
  await other.getByRole('button', { name: 'Play here' }).click();
  await expect(other.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await expect(page.getByRole('grid')).toHaveCount(0);
  await other.locator(`[data-cell-index="${first.wrongCell}"]`).press('Space');
  await other.waitForTimeout(350);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.getByRole('button', { name: 'Play here' }).click();
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await expect(
    page.locator(`[data-cell-index="${first.wrongCell}"]`),
  ).toHaveAttribute('aria-label', /marked X/);
  await expect(other.getByRole('grid')).toHaveCount(0);
});

test('F02 releases ownership after closing the active tab', async ({
  page,
  context,
}) => {
  await start(page);
  await page
    .locator(`[data-cell-index="${first.solutionCells[0]}"]`)
    .press('c');
  await expect
    .poll(() =>
      page.evaluate((key) => localStorage.getItem(key), first.sessionKey),
    )
    .not.toBeNull();
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Play here' })).toBeVisible();
  await page.close();
  await other.getByRole('button', { name: 'Play here' }).click();
  await expect(other.getByRole('grid').locator('.live-cat')).toHaveCount(1);
});

test('F02 never writes saves without browser coordination', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'locks', { value: undefined }),
  );
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Please update your browser' }),
  ).toBeVisible();
  await expect(page.getByRole('grid')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) =>
        key.startsWith('cat-territory-session-'),
      ),
    ),
  ).toEqual([]);
});

test('F02 grants only one simultaneous startup', async ({ page, context }) => {
  const other = await context.newPage();
  await Promise.all([page.goto('/'), other.goto('/')]);
  await expect
    .poll(
      async () =>
        (await page.getByRole('grid').count()) +
        (await other.getByRole('grid').count()),
    )
    .toBe(1);
  await expect
    .poll(
      async () =>
        (await page.getByRole('button', { name: 'Play here' }).count()) +
        (await other.getByRole('button', { name: 'Play here' }).count()),
    )
    .toBe(1);
});

test('F02 re-reads the saved game after a cached-page lifecycle', async ({
  page,
  context,
}) => {
  await start(page);
  await page
    .locator(`[data-cell-index="${first.solutionCells[0]}"]`)
    .press('c');
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true }),
    ),
  );
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await other
    .locator(`[data-cell-index="${first.solutionCells[1]}"]`)
    .press('c');
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    ),
  );
  await expect(page.getByRole('grid')).toHaveCount(0);
  await page.getByRole('button', { name: 'Play here' }).click();
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(2);
});
