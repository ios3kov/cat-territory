import { test, expect, type Page } from '@playwright/test';
import {
  getLevel,
  isGeneratedLevel,
  readGenerated,
  readLegacyGenerated,
} from '../src/infiniteLevels';
import type { CatalogLevel } from '../src/levelCatalog';
import {
  ACTIVE_PUZZLE_KEY,
  SESSION_RECOVERY_PREFIX,
  puzzleIdentity,
} from '../src/puzzleIdentity';
import { levelData } from './helpers/generatedLevel';

const persisted = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const first = persisted(levelData(0));
// Exact v5 base puzzle from 50eb4c5. Avoid generating a second cold Moon Run
// in the test process before testing real recovery through the browser Worker.
const moon: CatalogLevel = {
  id: 'endless-v5-33-10',
  name: 'Sleepy Terrace',
  size: 10,
  regions: [
    [2, 9, 9, 9, 9, 0, 0, 0, 0, 1],
    [2, 3, 3, 3, 9, 0, 0, 1, 1, 1],
    [2, 3, 3, 9, 9, 0, 0, 4, 4, 4],
    [2, 3, 3, 3, 9, 9, 9, 9, 9, 4],
    [2, 6, 6, 3, 9, 5, 5, 5, 4, 4],
    [6, 6, 8, 8, 9, 5, 5, 9, 9, 9],
    [6, 6, 8, 8, 9, 7, 7, 7, 9, 9],
    [6, 8, 8, 9, 9, 7, 9, 9, 9, 9],
    [6, 8, 8, 9, 7, 7, 7, 7, 7, 9],
    [6, 8, 9, 9, 9, 9, 9, 9, 9, 9],
  ],
  solution: [7, 9, 0, 3, 8, 6, 1, 5, 2, 4],
  difficulty: 'Hard',
  searchNodes: 50934,
  logicalScore: 930,
  source: 'generated',
  chapter: 5,
  chapterName: 'Moon Run',
  starterCats: [],
  special: 'moon-run',
};

function memoryStorage(run: (memory: Map<string, string>) => void) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const memory = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => void memory.set(key, value),
      removeItem: (key: string) => void memory.delete(key),
    },
  });
  try {
    run(memory);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
}

function pin(index: number, level: CatalogLevel) {
  return {
    schemaVersion: 1,
    generatorVersion: 5,
    index,
    identity: puzzleIdentity(level),
    level,
  };
}

function savedGame() {
  const empty = Array(first.level.size ** 2).fill(0) as number[];
  const cat = [...empty];
  cat[first.solutionCells[0]] = 2;
  const board = [...cat];
  board[first.wrongCell] = 1;
  return {
    board,
    history: [empty, cat],
    seconds: 12,
    started: true,
    mistakes: 1,
    usedHint: true,
    undos: 3,
    puzzleIdentity: puzzleIdentity(first.level),
  };
}

async function start(
  page: Page,
  index: number,
  entries: Record<string, string>,
) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ index, entries }) => {
      if (sessionStorage.getItem('cache-metadata-seeded')) return;
      sessionStorage.setItem('cache-metadata-seeded', '1');
      localStorage.setItem('cat-territory-progress-migrated-v3', '1');
      localStorage.setItem('cat-territory-current-level-v3', String(index));
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
      localStorage.setItem('cat-territory-auto-x-v1', 'off');
      localStorage.setItem('cat-territory-sound-enabled-v1', '0');
      for (const [key, value] of Object.entries(entries))
        localStorage.setItem(key, value);
    },
    { index, entries },
  );
  await page.goto('/');
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 60000 });
}

async function read(page: Page, key: string) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? 'null'),
    key,
  );
}

async function expectSavedMoves(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    first.level.name,
  );
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await expect(
    page.locator(`[data-cell-index="${first.wrongCell}"]`),
  ).toHaveAttribute('aria-label', /marked X/);
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true }),
  ).toBeEnabled();
}

test.describe('F09 cache metadata', () => {
  test('validates every metadata field before accepting a level', ({}, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium',
      'Pure validation runs once',
    );
    const malformed = [
      { name: { text: 'Broken' } },
      { name: undefined },
      { name: null },
      { name: 7 },
      { name: '' },
      { name: '   ' },
      { difficulty: null },
      { difficulty: {} },
      { difficulty: 'hard' },
      { difficulty: undefined },
      ...['searchNodes', 'logicalScore'].flatMap((field) =>
        [
          undefined,
          null,
          '1',
          -1,
          0.5,
          NaN,
          Infinity,
          Number.MAX_SAFE_INTEGER + 1,
        ].map((value) => ({ [field]: value })),
      ),
      { source: 'generated' },
      { source: null },
      { chapter: 2 },
      { chapter: '1' },
      { chapterName: {} },
      { chapterName: 'Endless' },
      { special: null },
      { special: 'moon-run' },
    ];
    expect(isGeneratedLevel(0, first.level)).toBe(true);
    for (const fields of malformed)
      expect(
        isGeneratedLevel(0, { ...first.level, ...fields }),
        String(fields),
      ).toBe(false);
    for (const value of [null, [], {}, false, 'level'])
      expect(isGeneratedLevel(0, value)).toBe(false);
  });

  test('keeps chapter, source and Moon Run contracts compatible', ({}, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium',
      'Pure validation runs once',
    );
    const plans = [
      [0, 1, 'Kitten Steps', 'curated'],
      [4, 2, 'House Rules', 'curated'],
      [10, 3, 'Long Hallways', 'curated'],
      [16, 4, 'Night Shift', 'curated'],
      [24, 5, 'Endless', 'generated'],
      [33, 5, 'Moon Run', 'generated'],
    ] as const;
    for (const [index, chapter, chapterName, source] of plans) {
      const level = index === 33 ? moon : getLevel(index);
      expect(level).toMatchObject({ chapter, chapterName, source });
      expect(isGeneratedLevel(index, persisted(level))).toBe(true);
      expect(isGeneratedLevel(index, { ...level, chapter: chapter + 1 })).toBe(
        false,
      );
      expect(
        isGeneratedLevel(index, { ...level, chapterName: 'Wrong chapter' }),
      ).toBe(false);
      expect(
        isGeneratedLevel(index, {
          ...level,
          source: source === 'curated' ? 'generated' : 'curated',
        }),
      ).toBe(false);
      expect(
        isGeneratedLevel(index, {
          ...level,
          special: index === 33 ? undefined : 'moon-run',
        }),
      ).toBe(false);
    }
    expect(isGeneratedLevel(33, { ...moon, difficulty: null })).toBe(false);
  });

  test('removes only the bad key across current and legacy cache formats', ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Pure storage runs once');
    memoryStorage((memory) => {
      const formats = [
        [first.cacheKey, () => readGenerated(0)],
        [first.cacheKey + '-adaptive-v2-1', () => readGenerated(0, 1)],
        [first.cacheKey + '-adaptive-1', () => readLegacyGenerated(0, 1)],
      ] as const;
      const protectedEntries = [
        [ACTIVE_PUZZLE_KEY, JSON.stringify(pin(0, first.level))],
        [first.sessionKey, JSON.stringify(savedGame())],
        ['cat-territory-current-level-v3', '0'],
      ] as const;
      for (const [key, value] of protectedEntries) memory.set(key, value);
      for (const [key] of formats) memory.set(key, JSON.stringify(first.level));
      for (const [key, reader] of formats) {
        expect(reader()).toEqual(first.level);
        for (const raw of [
          '',
          '{',
          'null',
          JSON.stringify({ ...first.level, name: {} }),
        ]) {
          memory.set(key, raw);
          expect(reader()).toBeNull();
          expect(memory.has(key)).toBe(false);
          for (const [otherKey, value] of protectedEntries)
            expect(memory.get(otherKey)).toBe(value);
          for (const [otherKey] of formats)
            if (otherKey !== key)
              expect(memory.get(otherKey)).toBe(JSON.stringify(first.level));
        }
        memory.set(key, JSON.stringify(first.level));
      }
      expect(readLegacyGenerated(0)).toEqual(first.level);
      localStorage.removeItem = () => {
        throw new Error('Storage unavailable');
      };
      memory.set(first.cacheKey, '{');
      expect(readGenerated(0)).toBeNull();
      expect(memory.get(first.cacheKey)).toBe('{');
    });
  });

  for (const [index, level, fields] of [
    [0, first.level, { name: { broken: true } }],
    [33, moon, { difficulty: null }],
  ] as const) {
    test(`regenerates a cold corrupted ${index === 33 ? 'Moon Run' : 'name'} cache before rendering`, async ({
      page,
    }) => {
      test.setTimeout(60000);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const key = `cat-territory-generated-v5-${index}`;
      await start(page, index, {
        [key]: JSON.stringify({ ...level, ...fields }),
      });
      await expect(page.getByRole('gridcell')).toHaveCount(level.size ** 2);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        level.name,
      );
      await expect(
        page.getByRole('button', { name: 'Retry', exact: true }),
      ).toHaveCount(0);
      if (index === 33)
        await expect(page.locator('.difficulty-badge')).toHaveText('Hard');
      expect(await read(page, key)).toEqual(level);
      expect((await read(page, ACTIVE_PUZZLE_KEY)).level).toEqual(level);
      await page.reload();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        level.name,
      );
      await expect(page.getByRole('gridcell')).toHaveCount(level.size ** 2);
      expect(errors).toEqual([]);
    });
  }

  test('retains a valid pin and saved moves when its generated cache is corrupt', async ({
    page,
  }) => {
    const pinned = pin(0, first.level);
    const corrupted = JSON.stringify({ ...first.level, name: {} });
    await start(page, 0, {
      [ACTIVE_PUZZLE_KEY]: JSON.stringify(pinned),
      [first.cacheKey]: corrupted,
      [first.sessionKey]: JSON.stringify(savedGame()),
    });
    await expectSavedMoves(page);
    await page.reload();
    await expectSavedMoves(page);
    expect(await read(page, ACTIVE_PUZZLE_KEY)).toEqual(pinned);
    expect(
      await page.evaluate((key) => localStorage.getItem(key), first.cacheKey),
    ).toBe(corrupted);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(
      page.locator(`[data-cell-index="${first.wrongCell}"]`),
    ).toHaveAttribute('aria-label', /empty/);
    await expect
      .poll(() => read(page, first.sessionKey))
      .toMatchObject({
        board: savedGame().history[1],
        history: [savedGame().history[0]],
        mistakes: 1,
        usedHint: true,
        undos: 4,
        puzzleIdentity: pinned.identity,
      });
    expect((await read(page, first.sessionKey)).seconds).toBeGreaterThanOrEqual(
      12,
    );
  });

  test('recovers a pin with invalid metadata from its compatible cache without losing moves', async ({
    page,
  }) => {
    const pinned = pin(0, first.level);
    await start(page, 0, {
      [ACTIVE_PUZZLE_KEY]: JSON.stringify({
        ...pinned,
        level: { ...first.level, name: {} },
      }),
      [first.cacheKey]: JSON.stringify(first.level),
      [first.sessionKey]: JSON.stringify(savedGame()),
    });
    await expectSavedMoves(page);
    expect(await read(page, ACTIVE_PUZZLE_KEY)).toEqual(pinned);
    await page.reload();
    await expectSavedMoves(page);
    const saved = await read(page, first.sessionKey);
    const { seconds, ...expected } = savedGame();
    expect(saved).toMatchObject(expected);
    expect(saved.seconds).toBeGreaterThanOrEqual(seconds);
    expect(
      await page.evaluate(
        (prefix) =>
          Object.keys(localStorage).filter((key) => key.startsWith(prefix)),
        SESSION_RECOVERY_PREFIX,
      ),
    ).toEqual([]);
  });
});
