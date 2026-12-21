import { expect, test } from '@playwright/test';
import { levelData, smartMarkCells } from './helpers/generatedLevel';

const levelOne = levelData(0);

async function seedGeneratedLevel(page: import('@playwright/test').Page) {
  await page.addInitScript(
    ({ level, cacheKey }) =>
      localStorage.setItem(cacheKey, JSON.stringify(level)),
    { level: levelOne.level, cacheKey: levelOne.cacheKey },
  );
}

test('two-step introduction teaches marks and cats then clears itself', async ({
  page,
}, testInfo) => {
  await seedGeneratedLevel(page);
  await page.goto('/');
  await expect(
    page.getByRole('region', { name: '1 of 2 · Mark a tile' }),
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('introduction.png') });
  await page.locator('.gesture-coach-cell').click();
  await expect(
    page.getByRole('region', { name: '2 of 2 · Find a cat' }),
  ).toBeVisible();
  await page.locator('.gesture-coach-cell').dblclick({ delay: 100 });
  await expect(
    page.getByRole('region', { name: '2 of 2 · Find a cat' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Hint', exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      localStorage.getItem('cat-territory-gesture-coach-v3'),
    ),
  ).toBe('done');
  await page.reload();
  await expect(page.locator('.gesture-coach')).toHaveCount(0);
});

test('introduction can be skipped and hints show clue and move without changing board', async ({
  page,
}, testInfo) => {
  // This case also captures a screenshot between the two hint interactions.
  test.setTimeout(60000);
  await seedGeneratedLevel(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip introduction' }).click();
  const firstCat = levelOne.solutionCells[0];
  await page
    .locator(`[data-cell-index="${firstCat}"]`)
    .click({ button: 'right' });
  await expect(
    page.locator(`[data-cell-index="${firstCat}"] .cat-face`),
  ).toHaveCount(1);
  await expect(page.locator('.board .mark-x')).toHaveCount(
    smartMarkCells(0, [firstCat]).length,
  );
  const before = await page
    .locator('[role=gridcell]')
    .evaluateAll((c) => c.map((x) => x.getAttribute('aria-label')));
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(page.locator('.hint-cell').first()).toBeVisible();
  await expect(page.locator('.board')).toHaveClass(/board-attention/);
  await expect(page.locator('.live-cat .cat-idle-body').first()).toHaveCSS(
    'animation-play-state',
    'paused',
  );
  await page.getByRole('button', { name: 'Show move' }).click();
  await expect(page.locator('.hint-target')).toBeVisible();
  await expect(page.locator('.hint-target .move-marker')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('hint-explanation.png') });
  await page.getByRole('button', { name: 'Close hint' }).click();
  expect(
    await page
      .locator('[role=gridcell]')
      .evaluateAll((c) => c.map((x) => x.getAttribute('aria-label'))),
  ).toEqual(before);
  await expect(page.locator('.hint-cell')).toHaveCount(0);
  await expect(page.locator('.live-cat .cat-idle-body').first()).toHaveCSS(
    'animation-play-state',
    'running',
  );
});

test('Hint is visually neutral until the idle timer actually expires', async ({
  page,
}) => {
  await page.clock.install();
  await seedGeneratedLevel(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip introduction' }).click();
  const hint = page.getByRole('button', { name: 'Hint', exact: true });
  await expect(hint).not.toHaveClass(/hint-attention/);
  await page.locator('[data-cell-index="9"]').click();
  await expect(hint).not.toHaveClass(/hint-attention/);
  await page.clock.runFor(300);
  await expect(page.locator('[data-cell-index="9"]')).toHaveAttribute(
    'aria-label',
    /marked X/,
  );
  await page.clock.fastForward(45001);
  await expect(hint).toHaveClass(/hint-attention/);
  await hint.click();
  await expect(hint).toHaveCount(0);
  await page.clock.fastForward(60000);
  await page.getByRole('button', { name: 'Close hint' }).click();
  const restored = page.getByRole('button', { name: 'Hint', exact: true });
  await expect(restored).not.toHaveClass(/hint-attention/);
});

test('turning a phone upright restores the same board and controls', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'Only phones need the rotation prompt');
  await seedGeneratedLevel(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  const tip = page.getByText('Turn your phone upright', { exact: true });
  const grid = page.getByRole('grid');
  await expect(tip).toBeHidden();
  await page.getByRole('button', { name: 'Skip introduction' }).click();
  const cell = grid.locator('[data-cell-index="9"]');
  await cell.tap();
  await expect(cell).toHaveAttribute('aria-label', /marked X/);
  const original = await grid.elementHandle();
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(tip).toBeInViewport({ ratio: 1 });
  await expect(grid).toBeHidden();
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(tip).toBeHidden();
  await expect(grid).toBeVisible();
  expect(await original!.evaluate((el) => el.isConnected)).toBe(true);
  await expect(cell).toHaveAttribute('aria-label', /marked X/);
  const board = (await grid.boundingBox())!;
  const dock = (await page.locator('.action-dock').boundingBox())!;
  expect(dock.y).toBeGreaterThanOrEqual(board.y + board.height - 1);
  for (const button of await page.locator('.action-row button').all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(42);
    await button.tap({ trial: true });
  }
  await page.getByRole('button', { name: 'Undo', exact: true }).tap();
  await expect(cell).toHaveAttribute('aria-label', /empty/);
});

test('the iPhone status area keeps the game background and clears the controls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await seedGeneratedLevel(page);
  await page.addInitScript(() =>
    localStorage.setItem('cat-territory-gesture-coach-v3', 'done'),
  );
  await page.goto('/');
  await expect(page.locator('.board')).toBeVisible();
  const background = await page
    .locator('html')
    .evaluate((html) => getComputedStyle(html).backgroundColor);
  expect.soft(background).toBe('rgb(7, 63, 61)');
  const meta = (name: string) =>
    page.locator(`meta[name="${name}"]`).getAttribute('content');
  expect(await meta('theme-color')).toBe('#073f3d');
  expect(await meta('viewport')).toContain('viewport-fit=cover');
  expect
    .soft(await meta('apple-mobile-web-app-status-bar-style'))
    .toBe('black-translucent');

  // Browser emulation has no native cutout. Exercise the existing inset variables.
  await page.locator('.app-shell').evaluate((shell) => {
    shell.style.setProperty('--safe-top', '59px');
    shell.style.setProperty('--safe-bottom', '34px');
  });
  const top = await page.locator('.top-actions button').first().boundingBox();
  const undo = await page
    .getByRole('button', { name: 'Undo', exact: true })
    .boundingBox();
  expect(top!.y).toBeGreaterThanOrEqual(59);
  expect(undo!.y + undo!.height).toBeLessThanOrEqual(852 - 34);
});
