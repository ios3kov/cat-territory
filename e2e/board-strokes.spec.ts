import { expect, test, type Page } from '@playwright/test';
import { levelData } from './helpers/generatedLevel';

const { level, solutionCells, cacheKey, sessionKey } = levelData(33);
const board = Array<number>(100).fill(0);
for (const i of solutionCells.slice(0, 9)) board[i] = 2;
const available = board.flatMap((value, i) => (value ? [] : [i]));

async function start(page: Page, history: number[][] = []) {
  await page.addInitScript(
    ({ level, cacheKey, sessionKey, board, history }) => {
      localStorage.setItem('cat-territory-progress-migrated-v3', '1');
      localStorage.setItem('cat-territory-current-level-v3', '33');
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
      localStorage.setItem('cat-territory-auto-x-v1', 'off');
      localStorage.setItem('cat-territory-sound-enabled-v1', '0');
      localStorage.setItem(cacheKey, JSON.stringify(level));
      localStorage.setItem(
        sessionKey,
        JSON.stringify({
          board,
          history,
          seconds: 40,
          started: true,
          mistakes: 0,
          usedHint: false,
        }),
      );
    },
    { level, cacheKey, sessionKey, board, history },
  );
  await page.goto('/');
  await expect(
    page.locator('.board:not(.board-assembling) .live-cat'),
  ).toHaveCount(9);
  // Synthetic events bypass Playwright's normal actionability checks.
  // Wait for stable, hittable tiles before sampling their centers.
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.locator('[data-cell-index="90"]').click({ trial: true });
}

type Sample = ['down' | 'move' | 'up' | 'cancel' | 'lost', number, number?];

// Simulate pointer capture on the source tile. A single evaluation keeps
// all supplied samples together even when the browser is slow.
function send(page: Page, origin: number, ...samples: Sample[]) {
  return page.evaluate(
    ({ origin, samples }) => {
      const cells = document.querySelectorAll('[data-cell-index]');
      for (const [type, index, pointerId = 1] of samples) {
        const rect = cells[index]?.getBoundingClientRect();
        const target = cells[pointerId === 1 ? origin : 99];
        target.dispatchEvent(
          new PointerEvent(
            type === 'lost' ? 'lostpointercapture' : 'pointer' + type,
            {
              pointerId,
              pointerType: 'touch',
              isPrimary: pointerId === 1,
              bubbles: true,
              cancelable: true,
              buttons: type === 'down' || type === 'move' ? 1 : 0,
              clientX: rect ? rect.x + rect.width / 2 : 1,
              clientY: rect ? rect.y + rect.height / 2 : 1,
            },
          ),
        );
      }
    },
    { origin, samples },
  );
}

function stroke(page: Page, start: number, ...path: number[]) {
  return send(
    page,
    start,
    ['down', start],
    ...path.map((i): Sample => ['move', i]),
    ['up', path.at(-1)!],
  );
}

function marks(page: Page) {
  return page
    .locator('[data-cell-index]:has(.mark-x:not(.erase-ghost))')
    .evaluateAll((nodes) =>
      nodes.map((node) => Number(node.getAttribute('data-cell-index'))),
    );
}

test('sparse strokes cross four rows, preserve cats and undo an entire erase', async ({
  page,
}) => {
  await start(page);
  for (let i = 0; i < 40; i += 10) await stroke(page, i, i + 9);
  const expected = available.filter((i) => i < 40);
  expect(expected).toHaveLength(36);
  await expect.poll(() => marks(page)).toEqual(expected);
  await expect(page.locator('.live-cat')).toHaveCount(9);
  const first = board[0] === 2 ? 9 : 0;
  await stroke(page, first, 9 - first);
  await expect.poll(() => marks(page)).toEqual(expected.filter((i) => i >= 10));
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => marks(page)).toEqual(expected);
});

test('a turn and backtrack within a frame follow only the touched segments', async ({
  page,
}) => {
  await start(page);
  await stroke(page, 90, 94, 14, 94);
  await expect
    .poll(() => marks(page))
    .toEqual(
      available.filter(
        (i) => (i >= 90 && i <= 94) || (i >= 14 && i % 10 === 4),
      ),
    );
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => marks(page)).toEqual([]);
});

test('off-board samples break a stroke and diagonal jumps do not fill corners', async ({
  page,
}) => {
  await start(page);
  await stroke(page, 90, 91, -1, 98, 52);
  await expect
    .poll(() => marks(page))
    .toEqual([90, 91, 98, 52].filter((i) => !board[i]).sort((a, b) => a - b));
});

test('a release alone can complete a fast stroke and capture loss cannot block the next gesture', async ({
  page,
}) => {
  await start(page);
  await send(page, 90, ['down', 90], ['move', 92]);
  await expect.poll(() => marks(page)).toEqual([90, 91, 92]);
  await send(page, 90, ['lost', 92]);
  await expect.poll(() => marks(page)).toEqual([]);
  await send(page, 99, ['down', 99], ['up', 90], ['lost', 90]);
  await expect
    .poll(() => marks(page))
    .toEqual([90, 91, 92, 93, 94, 95, 96, 97, 98, 99]);
});

test('leaving the board before crossing the touch threshold breaks the segment', async ({
  page,
}) => {
  await start(page);
  await page.evaluate(() => {
    const cells = document.querySelectorAll('[data-cell-index]');
    const left = cells[90].getBoundingClientRect();
    const right = cells[99].getBoundingClientRect();
    const y = left.y + left.height / 2;
    const send = (type: string, x: number) =>
      cells[90].dispatchEvent(
        new PointerEvent('pointer' + type, {
          pointerType: 'touch',
          pointerId: 1,
          isPrimary: true,
          bubbles: true,
          clientX: x,
          clientY: y,
        }),
      );
    send('down', left.x + 4);
    send('move', left.x - 6);
    send('move', right.x + right.width / 2);
    send('up', right.x + right.width / 2);
  });
  await expect.poll(() => marks(page)).toEqual([90, 99]);
});

test('another finger cannot steal or finish a stroke', async ({ page }) => {
  await start(page);
  await send(
    page,
    90,
    ['down', 90],
    ['move', 91],
    ['down', 99, 2],
    ['move', 96, 2],
    ['up', 96, 2],
    ['move', 94],
    ['up', 94],
  );
  await expect.poll(() => marks(page)).toEqual([90, 91, 92, 93, 94]);
});

for (const end of ['up', 'cancel'] as const) {
  test(`a held stroke pauses idle motion and ${end} restores it`, async ({
    page,
  }) => {
    const history =
      end === 'cancel'
        ? available
            .slice(0, 40)
            .map((i) => board.map((v, k) => (i === k ? 1 : v)))
        : [];
    await start(page, history);
    const states = () =>
      page
        .locator(
          '.live-cat .cat-head-turn, .live-cat .cat-idle-body, .live-cat .cat-muzzle, .live-cat .cat-lid',
        )
        .evaluateAll((nodes) => [
          ...new Set(
            nodes.map((node) => getComputedStyle(node).animationPlayState),
          ),
        ]);
    await expect.poll(states).toEqual(['running']);
    await send(page, 90, ['down', 90], ['move', 95]);
    await expect.poll(() => marks(page)).toEqual([90, 91, 92, 93, 94, 95]);
    await expect.poll(states).toEqual(['paused']);
    await send(page, 90, [end, 95]);
    await expect.poll(states).toEqual(['running']);
    if (end === 'cancel') {
      await expect.poll(() => marks(page)).toEqual([]);
      const saved = await page.evaluate((key) => {
        window.dispatchEvent(new Event('cat-territory:before-update'));
        return JSON.parse(localStorage.getItem(key)!);
      }, sessionKey);
      expect(saved).toMatchObject({ board, history });
    }
  });
}

test('reduced motion stays off after a stroke', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await stroke(page, 99, 90);
  await expect
    .poll(() => marks(page))
    .toEqual([90, 91, 92, 93, 94, 95, 96, 97, 98, 99]);
  await expect(page.locator('.live-cat .cat-head-turn').first()).toHaveCSS(
    'animation-name',
    'none',
  );
  await expect(page.locator('.live-cat .cat-idle-body').first()).toHaveCSS(
    'animation-name',
    'none',
  );
});
