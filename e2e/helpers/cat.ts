import { test as base, expect, type Page } from '@playwright/test';

// Install before the application creates timers. Tests that do not request a
// page, such as the generator checks, do not create this fixture.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.clock.install();
    await use(page);
  },
});

type CatOptions = {
  expectedCount?: 0 | 1;
  gapMs?: number;
};

// Call while the clock is running. Deliberate pauses elsewhere remain owned by
// their tests; every native touch pair restores running time before returning.
export async function toggleCat(
  page: Page,
  index: number,
  touch: boolean,
  { expectedCount = 1, gapMs = 100 }: CatOptions = {},
) {
  const cell = page.locator(`[data-cell-index="${index}"]`);
  if (!touch) {
    await cell.click({ button: 'right' });
    await expect(cell.locator('.cat-face')).toHaveCount(expectedCount);
    return;
  }
  await cell.scrollIntoViewIfNeeded();
  const bounds = (await cell.boundingBox())!;
  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2;
  const anchor = await page.evaluate(() => Date.now());
  try {
    // Fix Date before pauseAt so transport latency cannot move its target into
    // the past. Then let runFor advance Date while real-time timers stay paused.
    await page.clock.setFixedTime(anchor);
    await page.clock.pauseAt(anchor);
    await page.clock.setSystemTime(anchor);
    // Do not join a preparatory mouse click to this intended touch pair.
    await page.clock.runFor(300);
    await page.touchscreen.tap(x, y);
    await page.clock.runFor(gapMs);
    await page.touchscreen.tap(x, y);
    // Wrong cats are transient feedback. Check them before timers resume.
    await expect(cell.locator('.cat-face')).toHaveCount(expectedCount);
  } finally {
    try {
      await page.clock.setSystemTime(await page.evaluate(() => Date.now()));
    } finally {
      await page.clock.resume();
    }
  }
}
