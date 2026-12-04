import { test, expect, type Page } from '@playwright/test';
import { levelData } from './helpers/generatedLevel';

const first = levelData(0);
const profileKey = 'cat-territory-adaptive-difficulty-v1';
test.use({ reducedMotion: 'reduce' });

async function start(page: Page, legacy = false) {
  await page.addInitScript(
    ({ level, cacheKey, sessionKey, legacy }) => {
      if (sessionStorage.getItem('metrics-seeded')) return;
      sessionStorage.setItem('metrics-seeded', '1');
      localStorage.setItem('cat-territory-progress-migrated-v3', '1');
      localStorage.setItem('cat-territory-current-level-v3', '0');
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
      localStorage.setItem('cat-territory-auto-x-v1', 'off');
      localStorage.setItem('cat-territory-sound-enabled-v1', '0');
      localStorage.setItem(cacheKey, JSON.stringify(level));
      if (legacy)
        localStorage.setItem(
          sessionKey,
          JSON.stringify({
            board: Array(level.size ** 2).fill(0),
            history: [],
            seconds: 12,
            started: false,
            mistakes: 0,
            usedHint: false,
          }),
        );
    },
    { ...first, legacy },
  );
  await page.goto('/');
  await expect(page.getByRole('grid')).toBeVisible();
}

async function flush(page: Page) {
  return page.evaluate((key) => {
    window.dispatchEvent(new Event('cat-territory:before-update'));
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  }, first.sessionKey);
}

async function undoThreeTimes(page: Page) {
  for (let count = 0; count < 3; count++) {
    await page.locator(`[data-cell-index="${first.wrongCell}"]`).press('Space');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
  }
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true }),
  ).toBeDisabled();
}

async function finish(page: Page) {
  for (const cell of first.solutionCells)
    await page.locator(`[data-cell-index="${cell}"]`).press('c');
  await expect
    .poll(() =>
      page.evaluate((key) => {
        return JSON.parse(localStorage.getItem(key) ?? 'null')?.recent?.length;
      }, profileKey),
    )
    .toBe(1);
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!).recent[0],
    profileKey,
  );
}

test('F05 restores three Undo actions even when history is empty', async ({
  page,
}) => {
  await start(page);
  await undoThreeTimes(page);
  expect(await flush(page)).toMatchObject({ undos: 3, history: [] });
  await page.reload();
  await expect(page.getByRole('grid')).toBeVisible();
  expect((await finish(page)).undos).toBe(3);
});

test('F05 transfers the Undo count before the save debounce', async ({
  page,
  context,
}) => {
  await start(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Play here' })).toBeVisible();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 100));
  await undoThreeTimes(page);
  await other.getByRole('button', { name: 'Play here' }).click();
  await expect(other.getByRole('grid')).toBeVisible();
  expect((await finish(other)).undos).toBe(3);
});

test('F05 old sessions start with zero Undo actions', async ({ page }) => {
  await start(page, true);
  expect((await finish(page)).undos).toBe(0);
});

test('F05 Restart clears the Undo count', async ({ page }) => {
  await start(page);
  await undoThreeTimes(page);
  await page.locator(`[data-cell-index="${first.wrongCell}"]`).press('Space');
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await page.getByRole('button', { name: 'Restart?', exact: true }).click();
  expect((await finish(page)).undos).toBe(0);
});

test('F05 invalid Undo metadata does not discard valid board marks', async ({
  page,
}) => {
  await start(page);
  const counts = await page.evaluate(
    async ({ level, sessionKey, wrongCell }) => {
      const { loadLevelSession } = await import('/src/session.ts');
      return [-1, 1.5, '3', Number.MAX_SAFE_INTEGER + 1].map((undos) => {
        const board = Array(level.size ** 2).fill(0);
        board[wrongCell] = 1;
        localStorage.setItem(
          sessionKey,
          JSON.stringify({
            board,
            history: [],
            seconds: 0,
            started: false,
            undos,
          }),
        );
        const saved = loadLevelSession(level.id, level.size, level);
        return { undos: saved?.undos, mark: saved?.board[wrongCell] };
      });
    },
    first,
  );
  expect(counts).toEqual(Array(4).fill({ undos: 0, mark: 1 }));
});
