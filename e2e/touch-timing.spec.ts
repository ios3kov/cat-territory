import { expect, type Page } from '@playwright/test';
import { test, toggleCat } from './helpers/cat';
import { levelData } from './helpers/generatedLevel';

type TouchSample = {
  trusted: boolean;
  pointerType: string;
  cell: string | null;
  time: number;
  stamp: number;
};

declare global {
  interface Window {
    touchSamples: TouchSample[];
    touchTimerElapsed: number;
  }
}

const data = levelData(0);

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Native touchscreen contract requires touch support');
  await page.addInitScript(
    ({ level, cacheKey }) => {
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
      localStorage.setItem('cat-territory-auto-x-v1', 'off');
      localStorage.setItem(cacheKey, JSON.stringify(level));
      window.touchSamples = [];
      window.addEventListener(
        'pointerup',
        (event) => {
          const target = event.target;
          window.touchSamples.push({
            trusted: event.isTrusted,
            pointerType: event.pointerType,
            cell:
              target instanceof Element
                ? (target
                    .closest('[data-cell-index]')
                    ?.getAttribute('data-cell-index') ?? null)
                : null,
            time: Date.now(),
            // Playwright Clock virtualizes event.timeStamp too. This checks
            // application timing, not the physical delivery interval.
            stamp: event.timeStamp,
          });
        },
        true,
      );
    },
    { level: data.level, cacheKey: data.cacheKey },
  );
  await page.goto('/');
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.getByRole('grid')).not.toHaveClass(/board-assembling/);
});

function expectNativePair(samples: TouchSample[], index: number, gap: number) {
  expect(samples).toHaveLength(2);
  for (const sample of samples) {
    expect(sample.trusted).toBe(true);
    expect(sample.pointerType).toBe('touch');
    expect(sample.cell).toBe(String(index));
  }
  expect(samples[1].time - samples[0].time).toBe(gap);
  expect(samples[1].stamp - samples[0].stamp).toBe(gap);
}

async function expectRunningClock(page: Page) {
  await page.evaluate(() => {
    window.touchTimerElapsed = 0;
    const startedAt = Date.now();
    setTimeout(() => {
      window.touchTimerElapsed = Date.now() - startedAt;
    }, 30);
  });
  await expect
    .poll(() => page.evaluate(() => window.touchTimerElapsed))
    .toBeGreaterThanOrEqual(30);
}

for (const gap of [69, 70, 240, 241]) {
  test(`native touch keeps the inclusive double-tap boundary at ${gap}ms`, async ({
    page,
  }) => {
    const index = data.solutionCells[0];
    await toggleCat(page, index, true, {
      gapMs: gap,
      expectedCount: gap >= 70 && gap <= 240 ? 1 : 0,
    });
    expectNativePair(
      await page.evaluate(() => window.touchSamples),
      index,
      gap,
    );
    await expectRunningClock(page);
  });
}

test('the first contact does not commit an X during a double tap', async ({
  page,
}) => {
  const cell = page.locator(`[data-cell-index="${data.solutionCells[0]}"]`);
  const mark = cell.locator('.mark-x:not(.erase-ghost)');
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await page.clock.pauseAt(new Date(Date.now() + 500));
  await cell.tap();
  await page.clock.runFor(200);
  await expect(mark).toHaveCount(0);
  await expect(cell.locator('.tap-preview')).toBeVisible();
  await expect(undo).toBeDisabled();
  await cell.tap();
  await page.clock.runFor(500);
  await expect(cell.locator('.live-cat')).toHaveCount(1);
  await expect(cell.locator('.tap-preview')).toHaveCount(0);
  await expect(cell).not.toHaveClass(/tap-erase/);
  await undo.click();
  await expect(mark).toHaveCount(0);
  await cell.tap();
  await page.clock.runFor(500);
  await expect(mark).toHaveCount(1);
  await cell.tap();
  await page.clock.runFor(150);
  await expect(mark).toHaveCount(1);
  await cell.tap();
  await page.clock.runFor(500);
  await expect(cell.locator('.live-cat')).toHaveCount(1);
  await expect(cell.locator('.tap-preview')).toHaveCount(0);
  await expect(cell).not.toHaveClass(/tap-erase/);
  await undo.click();
  await expect(mark).toHaveCount(1);
});

test('native helper checks placement, removal and transient mistakes before resuming timers', async ({
  page,
}) => {
  const index = data.solutionCells[0];
  await toggleCat(page, index, true);
  await expectRunningClock(page);
  await toggleCat(page, index, true, { expectedCount: 0 });
  await expectRunningClock(page);

  // Match the preparatory mouse click in the three-mistakes scenario.
  await page.locator(`[data-cell-index="${data.wrongCell}"]`).click();
  await toggleCat(page, data.wrongCell, true);
  await expectRunningClock(page);
  await expect(
    page.locator(`[data-cell-index="${data.wrongCell}"] .cat-face`),
  ).toHaveCount(0);
  await expect(
    page.getByRole('img', { name: '1 of 3 mistakes' }),
  ).toBeVisible();

  const samples = await page.evaluate(() => window.touchSamples);
  const touches = samples.filter((sample) => sample.pointerType === 'touch');
  expect(touches).toHaveLength(6);
  expectNativePair(touches.slice(0, 2), index, 100);
  expectNativePair(touches.slice(2, 4), index, 100);
  expectNativePair(touches.slice(4, 6), data.wrongCell, 100);
  const mouse = samples.findLast((sample) => sample.pointerType === 'mouse')!;
  expect(touches[4].time - mouse.time).toBeGreaterThanOrEqual(300);
});

test('an update saves a released single tap once even before the double-tap deadline', async ({
  page,
}) => {
  const index = data.wrongCell;
  const cell = page.getByRole('gridcell').nth(index);
  const now = await page.evaluate(() => Date.now());
  await page.clock.setFixedTime(now);
  await page.clock.pauseAt(now);
  await page.clock.setSystemTime(now);
  await cell.tap();
  await page.clock.runFor(100);
  await expect(cell).toHaveAttribute('aria-label', /empty/);
  const read = () =>
    page.evaluate((key) => {
      window.dispatchEvent(
        new Event('cat-territory:before-update', { cancelable: true }),
      );
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    }, data.sessionKey);
  const saved = await read();
  expect(saved?.board[index]).toBe(1);
  expect(saved.history).toHaveLength(1);
  await page.clock.runFor(600);
  await expect(cell).toHaveAttribute('aria-label', /marked X/);
  expect((await read()).history).toEqual(saved.history);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(cell).toHaveAttribute('aria-label', /empty/);
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true }),
  ).toBeDisabled();
});

test('touch feedback appears before the timer, then settles without drawing twice', async ({
  page,
}) => {
  const cell = page.getByRole('gridcell').nth(data.wrongCell);
  const now = await page.evaluate(() => Date.now());
  await page.clock.setFixedTime(now);
  await page.clock.pauseAt(now);
  await page.clock.setSystemTime(now);
  await cell.tap();
  await expect(cell.locator('.tap-preview')).toBeVisible();
  await expect(cell).toHaveAttribute('aria-label', /empty/);
  await page.clock.runFor(240);
  await expect(cell.locator('.tap-preview')).toHaveCount(1);
  await page.clock.runFor(1);
  await expect(cell.locator('.tap-preview,.mark-x-drawn')).toHaveCount(0);
  await expect(cell.locator('img.mark-x')).toBeVisible();
  await cell.tap();
  await expect(cell).toHaveClass(/tap-erase/);
  await expect(cell).toHaveAttribute('aria-label', /marked X/);
  await page.clock.runFor(241);
  await expect(cell.locator('.mark-x,.tap-preview')).toHaveCount(0);
  await expect(cell).not.toHaveClass(/tap-erase/);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(cell.locator('.mark-x')).toHaveCount(1);
});

test('Undo while a second mark is pending keeps the previous move', async ({
  page,
}) => {
  const [first, second] = [0, 1].map((i) => page.getByRole('gridcell').nth(i));
  await page.clock.pauseAt(new Date(Date.now() + 500));
  await first.tap();
  await second.tap();
  await expect(first.locator('.mark-x')).toHaveCount(1);
  await expect(second.locator('.tap-preview')).toHaveCount(1);
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await page.clock.runFor(500);
  await expect(first.locator('.mark-x')).toHaveCount(1);
  await expect(second.locator('.tap-preview,.mark-x')).toHaveCount(0);
  await undo.click();
  await expect(first.locator('.mark-x')).toHaveCount(0);
});
