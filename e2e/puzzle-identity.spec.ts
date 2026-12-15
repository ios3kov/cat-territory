import { test, expect, type Page } from '@playwright/test';
import { levelData } from './helpers/generatedLevel';
import { getLevel } from '../src/infiniteLevels';
import type { CatalogLevel } from '../src/levelCatalog';

const persisted = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const current = persisted(levelData(13));
// The actual v5 offset +1 puzzle from 50eb4c5. Migration fixtures must not
// change when the current adaptive selector starts choosing other candidates.
const alternate: CatalogLevel = {
  id: 'generated-v1-13-7',
  name: 'Amber Rooftop',
  size: 7,
  regions: [
    [0, 0, 6, 6, 6, 6, 6],
    [0, 0, 0, 6, 2, 1, 1],
    [6, 6, 6, 6, 2, 1, 6],
    [6, 3, 3, 4, 2, 1, 6],
    [6, 3, 3, 4, 5, 1, 6],
    [6, 3, 4, 4, 5, 5, 6],
    [6, 6, 6, 6, 6, 6, 6],
  ],
  solution: [0, 6, 4, 1, 3, 5, 2],
  difficulty: 'Medium',
  searchNodes: 251,
  logicalScore: 47,
  source: 'curated',
  chapter: 3,
  chapterName: 'Long Hallways',
  starterCats: [],
};
const future = persisted(levelData(14));
const futureAlternate = persisted(getLevel(14, 1));
const pinKey = 'cat-territory-active-puzzle-v1';
const profileKey = 'cat-territory-adaptive-difficulty-v1';
const recoveryPrefix = 'cat-territory-session-recovery-v1-';

async function start(
  page: Page,
  options: { legacy?: string; offset?: number; denyBackup?: boolean } = {},
) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ data, other, next, nextOther, options, recoveryPrefix }) => {
      if (options.denyBackup) {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key.startsWith(recoveryPrefix))
            throw new DOMException('Backup full', 'QuotaExceededError');
          return set.call(this, key, value);
        };
      }
      if (sessionStorage.getItem('puzzle-identity-seeded')) return;
      sessionStorage.setItem('puzzle-identity-seeded', '1');
      localStorage.setItem('cat-territory-progress-migrated-v3', '1');
      localStorage.setItem('cat-territory-current-level-v3', '13');
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
      localStorage.setItem('cat-territory-auto-x-v1', 'off');
      localStorage.setItem('cat-territory-sound-enabled-v1', '0');
      localStorage.setItem(
        'cat-territory-adaptive-difficulty-v1',
        JSON.stringify({
          offset: options.offset ?? 0,
          direction: 1,
          streak: 1,
          recent: [
            {
              size: 7,
              seconds: 70,
              mistakes: 0,
              usedHint: false,
              undos: 0,
              pace: 70 / 49,
            },
          ],
        }),
      );
      localStorage.setItem(data.cacheKey, JSON.stringify(data.level));
      localStorage.setItem(
        data.cacheKey + '-adaptive-1',
        JSON.stringify(other),
      );
      localStorage.setItem(next.cacheKey, JSON.stringify(next.level));
      localStorage.setItem(
        next.cacheKey + '-adaptive-1',
        JSON.stringify(nextOther),
      );
      if (options.legacy) localStorage.setItem(data.sessionKey, options.legacy);
    },
    {
      data: current,
      other: alternate,
      next: future,
      nextOther: futureAlternate,
      options,
      recoveryPrefix,
    },
  );
  await page.goto('/');
  await expect(page.getByRole('grid')).toBeVisible();
}

async function pinned(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), pinKey);
}

async function backups(page: Page) {
  return page.evaluate(
    (prefix) =>
      Object.keys(localStorage)
        .filter((key) => key.startsWith(prefix))
        .map((key) => localStorage.getItem(key)),
    recoveryPrefix,
  );
}

function legacy(board: number[]) {
  return JSON.stringify({
    board,
    history: [Array(49).fill(0)],
    seconds: 12,
    started: false,
    mistakes: 1,
    usedHint: true,
  });
}

test('F03 pins complete geometry before play and restores it after adaptive and cache changes', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await start(page);
  expect(await pinned(page)).toMatchObject({ index: 13, level: current.level });
  await page
    .locator(`[data-cell-index="${current.solutionCells[0]}"]`)
    .press('c');
  await page.locator(`[data-cell-index="${current.wrongCell}"]`).press('Space');
  await expect
    .poll(() =>
      page.evaluate((key) => {
        const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
        return saved?.puzzleIdentity;
      }, current.sessionKey),
    )
    .toBeTruthy();
  await page.evaluate((key) => {
    const profile = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...profile, offset: 1 }));
    for (const name of Object.keys(localStorage))
      if (name.startsWith('cat-territory-generated-'))
        localStorage.removeItem(name);
  }, profileKey);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    current.level.name,
  );
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await expect(
    page.locator(`[data-cell-index="${current.wrongCell}"]`),
  ).toHaveAttribute('aria-label', /marked X/);
  expect((await pinned(page)).level).toEqual(current.level);
  await page.screenshot({ path: testInfo.outputPath('pinned-restored.png') });
  expect(
    await page.evaluate((key) => localStorage.getItem(key), current.cacheKey),
  ).toBeNull();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await expect(
    page.locator(`[data-cell-index="${current.wrongCell}"]`),
  ).toHaveAttribute('aria-label', /empty/);
  expect(errors).toEqual([]);
});

test('F03 background preparation and resource reads do not activate future puzzles', async ({
  page,
}) => {
  await start(page);
  const before = await pinned(page);
  const result = await page.evaluate(async (key) => {
    const resource = await import('/src/levelResource.ts');
    await resource.prepareLevel(14);
    const first = resource.peekLevel(14);
    const profile = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...profile, offset: 1 }));
    await resource.prepareLevel(14);
    return {
      first,
      next: resource.getLevel(14),
      preview: resource.peekLevel(14),
    };
  }, profileKey);
  expect(result.first).toEqual(future.level);
  expect(result.next).toEqual(futureAlternate);
  expect(result.preview).toEqual(futureAlternate);
  expect(await pinned(page)).toEqual(before);
});

test('F03 restores compatible legacy v3 moves from an older cached variant', async ({
  page,
}) => {
  const row = current.level.solution.findIndex(
    (col, index) => col !== alternate.solution[index],
  );
  expect(row).toBeGreaterThanOrEqual(0);
  const board = Array(49).fill(0);
  board[row * 7 + current.level.solution[row]] = 2;
  const raw = legacy(board);
  await start(page, { legacy: raw, offset: 1 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    current.level.name,
  );
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  expect((await pinned(page)).level).toEqual(current.level);
  expect(await backups(page)).toContain(raw);
  await page.reload();
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  expect((await pinned(page)).level).toEqual(current.level);
});

test('F04 recovers and pins a nonzero v5 variant after adaptive cache versioning', async ({
  page,
}) => {
  const board = Array(49).fill(0);
  board[alternate.solution[0]] = 2;
  const raw = legacy(board);
  await start(page, { legacy: raw, offset: 0 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    alternate.name,
  );
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  expect((await pinned(page)).level).toEqual(alternate);
  expect(await backups(page)).toContain(raw);
  const caches = await page.evaluate(async () => {
    const levels = await import('/src/infiniteLevels.ts');
    return {
      legacy: levels.readLegacyGenerated(13, 1),
      current: levels.readGenerated(13, 1),
    };
  });
  expect(caches.legacy).toEqual(alternate);
  expect(caches.current).toBeNull();
  await page.evaluate((key) => {
    const profile = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...profile, offset: 1 }));
    for (const name of Object.keys(localStorage))
      if (name.startsWith('cat-territory-generated-'))
        localStorage.removeItem(name);
  }, profileKey);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    alternate.name,
  );
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  expect((await pinned(page)).level).toEqual(alternate);
});

test('F03 retains the exact ambiguous legacy payload without claiming its original geometry', async ({
  page,
}) => {
  const board = Array(49).fill(0);
  board[0] = 1;
  const raw = legacy(board);
  await start(page, { legacy: raw, offset: 1 });
  expect(await backups(page)).toContain(raw);
  await expect(page.locator('[data-cell-index="0"]')).toHaveAttribute(
    'aria-label',
    /marked X/,
  );
});

test('F03 keeps an unmatched original and its backup when starting a new board', async ({
  page,
}, testInfo) => {
  const board = Array(49).fill(0);
  board[0] = board[1] = 2;
  const raw = legacy(board);
  await start(page, { legacy: raw });
  await expect(
    page.getByText(/An older save could not be matched/),
  ).toBeVisible();
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(0);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), current.sessionKey),
  ).toBe(raw);
  expect(await backups(page)).toContain(raw);
  await page.screenshot({ path: testInfo.outputPath('legacy-recovery.png') });
  await page.locator(`[data-cell-index="${current.wrongCell}"]`).press('Space');
  await expect(
    page.getByRole('region', { name: 'Saved game', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Restart', exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate((key) => localStorage.getItem(key), current.sessionKey),
    )
    .not.toBe(raw);
  expect(await backups(page)).toContain(raw);
});

test('F03 cannot replace or clear an unmatched save when its backup cannot be written', async ({
  page,
}) => {
  const board = Array(49).fill(0);
  board[0] = board[1] = 2;
  const raw = legacy(board);
  await start(page, { legacy: raw, denyBackup: true });
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator(`[data-cell-index="${current.wrongCell}"]`).press('Space');
  await page.evaluate(async () => {
    const { BEFORE_UPDATE_EVENT } =
      await import('/src/serviceWorkerUpdates.ts');
    window.dispatchEvent(new Event(BEFORE_UPDATE_EVENT));
  });
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await page.getByRole('button', { name: 'Restart?', exact: true }).click();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), current.sessionKey),
  ).toBe(raw);
  const cleared = await page.evaluate(async (level) => {
    const sessions = await import('/src/session.ts');
    return sessions.clearLevelSession(level.id, level);
  }, current.level);
  expect(cleared).toBe(false);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), current.sessionKey),
  ).toBe(raw);
});

test('F03 transfers the same pinned puzzle between owners after its generated cache disappears', async ({
  page,
  context,
}) => {
  await start(page);
  await page
    .locator(`[data-cell-index="${current.solutionCells[0]}"]`)
    .press('c');
  const other = await context.newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Play here' }).click();
  await expect(other.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await other.evaluate((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({ offset: 1, direction: 0, streak: 0, recent: [] }),
    );
    for (const name of Object.keys(localStorage))
      if (name.startsWith('cat-territory-generated-'))
        localStorage.removeItem(name);
  }, profileKey);
  await page.getByRole('button', { name: 'Play here' }).click();
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    current.level.name,
  );
  expect((await pinned(page)).level).toEqual(current.level);
});

test('F03 counts a victory once and rejects completion from a non-owner', async ({
  page,
  context,
}) => {
  await start(page);
  for (const cell of current.solutionCells)
    await page.locator(`[data-cell-index="${cell}"]`).press('c');
  await expect
    .poll(() =>
      page.evaluate(() =>
        localStorage.getItem('cat-territory-current-level-v3'),
      ),
    )
    .toBe('14');
  const record = async (target: Page, levelIndex: number) =>
    target.evaluate(async (levelIndex) => {
      const keys = [
        'cat-territory-current-level-v3',
        'cat-territory-achievements-v2',
        'cat-territory-adaptive-difficulty-v1',
      ];
      const before = keys.map((key) => localStorage.getItem(key));
      const completion = await import('/src/gameCompletion.ts');
      const result = completion.recordGameCompletion({
        levelIndex,
        size: 7,
        seconds: 10,
        mistakes: 0,
        usedHint: false,
        undos: 0,
      });
      return {
        before,
        after: keys.map((key) => localStorage.getItem(key)),
        result,
      };
    }, levelIndex);
  const duplicate = await record(page, 13);
  expect(duplicate.result).toMatchObject({
    firstCompletion: false,
    achievements: [],
  });
  expect(duplicate.after).toEqual(duplicate.before);
  const profile = JSON.parse(duplicate.before[2]!);
  expect(profile.streak).toBe(2);
  expect(profile.recent).toHaveLength(2);
  const stats = JSON.parse(duplicate.before[1]!).stats;
  expect(stats.flawless).toBe(1);
  expect(stats.noHint).toBe(1);
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Play here' })).toBeVisible();
  const rejected = await record(other, 14);
  expect(rejected.result).toBeNull();
  expect(rejected.after).toEqual(rejected.before);
});

test('F03 finishes a restored complete board exactly once', async ({
  page,
}) => {
  const board = Array(49).fill(0);
  for (const cell of current.solutionCells) board[cell] = 2;
  await start(page, { legacy: legacy(board) });
  await expect
    .poll(() =>
      page.evaluate(() =>
        localStorage.getItem('cat-territory-current-level-v3'),
      ),
    )
    .toBe('14');
  const before = await page.evaluate(
    (key) => ({
      profile: localStorage.getItem(key),
      stats: localStorage.getItem('cat-territory-achievements-v2'),
    }),
    profileKey,
  );
  expect(JSON.parse(before.profile!).recent).toHaveLength(2);
  expect(JSON.parse(before.stats!).stats.bestBySize['7']).toBe(12);
  const score = await page.locator('.completion-summary').textContent();
  for (let refresh = 0; refresh < 2; refresh++) {
    await page.reload();
    await expect(page.getByRole('grid')).toHaveAttribute(
      'aria-label',
      /Puzzle level 14,/,
    );
    await expect(page.locator('.room-reveal')).toHaveAttribute(
      'data-arrivals',
      'resting',
    );
    await expect(page.locator('.completion-summary')).toHaveText(score!);
    await expect(page.locator('.field-cover')).toHaveCount(0);
    expect((await pinned(page)).index).toBe(13);
  }
  await page.getByRole('button', { name: 'Next level', exact: true }).click();
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 15,/,
  );
  await page.reload();
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 15,/,
  );
  expect((await pinned(page)).index).toBe(14);
  expect(
    await page.evaluate(
      (key) => ({
        profile: localStorage.getItem(key),
        stats: localStorage.getItem('cat-territory-achievements-v2'),
      }),
      profileKey,
    ),
  ).toEqual(before);
});
