import { expect, test as nativeTest, type Page } from '@playwright/test';
import { getLevel } from '../src/infiniteLevels';
import { duration as roomDuration } from '../src/room/jumps';
import { continueFromRoom, rollYarn, slideToNext } from './helpers/slide';
import { test, toggleCat } from './helpers/cat';

// These end-to-end cases now include the real room reveal, the cat arrivals
// and a separate handoff. Keep individual interaction deadlines unchanged.
test.describe.configure({ timeout: 60000 });

const slider = (page: Page) => page.locator('.slide-handle');
const track = (page: Page) => page.getByTestId('next-level-slide');

async function start(
  page: Page,
  index = 0,
  almostWon = false,
  seedNextLevel = false,
) {
  const level = getLevel(index),
    nextLevel = seedNextLevel ? getLevel(index + 1) : null;
  const cats = level.solution.map((col, row) => row * level.size + col);
  const board = Array(level.size * level.size).fill(0);
  if (almostWon) for (const cell of cats.slice(0, -1)) board[cell] = 2;
  await page.addInitScript(
    ({ index, level, nextLevel, board, almostWon }) => {
      if (sessionStorage.getItem('slide-test-seeded')) return;
      sessionStorage.setItem('slide-test-seeded', '1');
      localStorage.setItem('cat-territory-progress-migrated-v3', '1');
      localStorage.setItem('cat-territory-current-level-v3', String(index));
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
      localStorage.setItem(
        'cat-territory-generated-v5-' + index,
        JSON.stringify(level),
      );
      if (nextLevel)
        localStorage.setItem(
          'cat-territory-generated-v5-' + (index + 1),
          JSON.stringify(nextLevel),
        );
      if (almostWon)
        localStorage.setItem(
          'cat-territory-session-v3-' + level.id,
          JSON.stringify({
            board,
            seconds: 40,
            history: [],
            mistakes: 0,
            usedHint: false,
          }),
        );
    },
    { index, level, nextLevel, board, almostWon },
  );
  await page.goto('/');
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.getByRole('grid')).not.toHaveClass(/board-assembling/);
  return cats;
}

async function placeCat(page: Page, index: number, touch: boolean) {
  await toggleCat(page, index, touch);
  await page.waitForTimeout(420);
}

async function win(
  page: Page,
  touch: boolean,
  index = 0,
  seedNextLevel = false,
) {
  const cells = await start(page, index, true, seedNextLevel);
  await placeCat(page, cells.at(-1)!, touch);
  await expect(slider(page)).toHaveAttribute('data-disabled', 'false');
}

test('victory slider matches the action row with a round yarn handle', async ({
  page,
  isMobile,
}, testInfo) => {
  const cats = await start(page);
  const beforeRow = (await page.locator('.action-row').boundingBox())!;
  const beforeButton = (await page
    .locator('.action-row button')
    .first()
    .boundingBox())!;
  for (const cat of cats) await placeCat(page, cat, isMobile);
  await expect(slider(page)).toHaveAttribute('data-disabled', 'false');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.locator('.board .cat-face')).toHaveCount(5);
  await expect(page.locator('.completion-summary')).toContainText('pts');
  await expect(
    page.getByRole('button', { name: 'Next level', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Hint', exact: true }),
  ).toHaveCount(0);
  const after = (await track(page).boundingBox())!;
  const handle = (await slider(page).boundingBox())!;
  const prompt = track(page).locator('.slide-copy strong');
  await expect(prompt).toHaveText('Roll to reveal the room');
  const label = (await prompt.boundingBox())!;
  expect(label.x + label.width / 2).toBeCloseTo(after.x + after.width / 2, 0);
  expect(label.x).toBeGreaterThan(handle.x + handle.width);
  expect(after.x).toBeCloseTo(beforeRow.x, 0);
  expect(after.width).toBeCloseTo(beforeRow.width, 0);
  expect(after.height).toBeCloseTo(beforeButton.height, 0);
  expect(after.y + after.height / 2).toBeCloseTo(
    beforeRow.y + beforeRow.height / 2,
    0,
  );
  expect(handle.width).toBeGreaterThanOrEqual(44);
  expect(Math.abs(handle.width - handle.height)).toBeLessThanOrEqual(4);
  expect(handle.height).toBeCloseTo(after.height, 0);
  await page.screenshot({
    path: testInfo.outputPath('victory-slide.png'),
    fullPage: true,
  });
  await slideToNext(page);
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 2,/,
  );
  await expect(page.getByRole('grid')).not.toHaveClass(/board-assembling/);
  await expect(slider(page)).toHaveCount(0);
  await expect(page.locator('.action-row button')).toHaveCount(4);
  await expect(
    page.getByRole('button', { name: 'Hint', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.board .cat-face, .board .mark-x')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 2,/,
  );
});

nativeTest(
  'reload keeps the finished Rainy Garden until Next level',
  async ({ page }) => {
    await page.setViewportSize({ width: 430, height: 776 });
    const cells = await start(page, 13, true, true);
    await expect(page.locator('.field-cover')).toHaveCount(0);
    await page.locator(`[data-cell-index="${cells.at(-1)!}"]`).press('c');
    const room = page.locator('.room-reveal');
    await rollYarn(page);
    await expect(room).toHaveAttribute('data-arrivals', 'resting', {
      timeout: 8000,
    });
    // Composite both states before exporting either one. Encoding a
    // transparent PNG on just one side rounds WebKit's alpha twice.
    const capture = () =>
      room.evaluate((el: HTMLCanvasElement) => {
        const canvas = document.createElement('canvas');
        canvas.width = el.width;
        canvas.height = el.height;
        const ctx = canvas.getContext('2d')!;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(el, 0, 0);
        return canvas.toDataURL();
      });
    const before = await capture();
    const score = await page
      .locator('.completion-summary')
      .getAttribute('aria-label');
    const paws = await page
      .locator('.paw-progress-icon')
      .evaluateAll((nodes) => nodes.map((n) => getComputedStyle(n).color));
    await page.reload();
    await expect(room).toHaveAttribute('data-arrivals', 'resting');
    await expect(track(page)).toHaveAttribute('data-state', 'resting');
    await expect(page.locator('.completion-summary')).toHaveAttribute(
      'aria-label',
      score!,
    );
    expect(
      await page
        .locator('.paw-progress-icon')
        .evaluateAll((nodes) => nodes.map((n) => getComputedStyle(n).color)),
    ).toEqual(paws);
    const after = await capture();
    const diff = await page.evaluate(
      async ([first, second]) => {
        if (first === second) return { peak: 0, mean: 0 };
        const pixels = async (src: string) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(image, 0, 0);
          return ctx.getImageData(0, 0, canvas.width, canvas.height);
        };
        const a = await pixels(first),
          b = await pixels(second);
        if (a.width !== b.width || a.height !== b.height)
          throw new Error('Reload changed the room resolution');
        let peak = 0,
          total = 0;
        for (let i = 0; i < a.data.length; i++) {
          const delta = Math.abs(a.data[i] - b.data[i]);
          peak = Math.max(peak, delta);
          total += delta;
        }
        return { peak, mean: total / a.data.length };
      },
      [before, after],
    );
    expect(diff.peak).toBeLessThanOrEqual(4);
    expect(diff.mean).toBeLessThan(0.05);
    await continueFromRoom(page);
    await expect(page.getByRole('grid')).toHaveAccessibleName(
      /^Puzzle level 15,/,
    );
    await page.reload();
    await expect(page.getByRole('grid')).toHaveAccessibleName(
      /^Puzzle level 15,/,
    );
    await expect(room).toHaveCount(0);
  },
);

nativeTest(
  'a finished room stays furnished across two home screen round trips',
  async ({ page }) => {
    const cells = await start(page, 0, true, true);
    await page.locator(`[data-cell-index="${cells.at(-1)!}"]`).press('c');
    await rollYarn(page);
    const next = page.getByRole('button', { name: 'Next level', exact: true });
    await expect(next).toBeVisible({ timeout: 8000 });
    const summary = page.locator('.completion-summary');
    const score = await summary.getAttribute('aria-label');
    const lockHeld = () =>
      page.evaluate(async () =>
        (await navigator.locks.query()).held?.some(
          (lock) => lock.name === 'cat-territory-active-game-v1',
        ),
      );
    for (let cycle = 0; cycle < 2; cycle++) {
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          value: 'hidden',
        });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect.poll(lockHeld).toBe(false);
      await expect(page.getByText('Game paused', { exact: true })).toHaveCount(
        0,
      );
      const frozen = page.locator('.room-reveal[data-arrivals="resting"]');
      await expect(frozen).toBeVisible();
      const copy = await frozen.evaluateHandle((c: HTMLCanvasElement) => c);
      expect(
        await frozen.evaluate((room: HTMLCanvasElement) => {
          const next = document.querySelector('.room-next');
          if (next && !next.closest('[inert], :disabled')) return false;
          // A cloned canvas can have the right dimensions but no pixels.
          const probe = document.createElement('canvas');
          probe.width = probe.height = 16;
          const ctx = probe.getContext('2d')!;
          ctx.drawImage(room, 0, 0, 16, 16);
          return ctx.getImageData(0, 0, 16, 16).data.some((v) => v > 0);
        }),
      ).toBe(true);
      const result = await page.evaluate(async () => {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          value: 'visible',
        });
        document.dispatchEvent(new Event('visibilitychange'));
        // Watch every rendered frame until the interactive room takes over.
        const deadline = performance.now() + 8000;
        while (performance.now() < deadline) {
          await new Promise<number>((resolve) =>
            requestAnimationFrame(resolve),
          );
          if (
            document.querySelector('.overlay h1')?.textContent === 'Game paused'
          )
            return 'false tab conflict';
          const rooms = document.querySelectorAll<HTMLCanvasElement>(
            '.room-reveal[data-arrivals="resting"]',
          );
          const visible = [...rooms].filter((room) => {
            const style = getComputedStyle(room);
            return (
              room.width &&
              room.height &&
              room.getClientRects().length &&
              style.visibility === 'visible' &&
              style.opacity === '1'
            );
          });
          if (!visible.length) return 'missing room';
          if (
            visible.some((room) => !room.closest('[inert]')) &&
            document.querySelector('.room-next:enabled')
          )
            return 'ready';
        }
        return 'timed out';
      });
      expect(result).toBe('ready');
      await expect.poll(() => copy.evaluate((c) => c.width)).toBe(0);
      await copy.dispose();
      await expect.poll(lockHeld).toBe(true);
      await expect(page.getByRole('grid')).toHaveAccessibleName(
        /^Puzzle level 1,/,
      );
      await expect(summary).toHaveAttribute('aria-label', score!);
      await expect(next).toBeEnabled();
    }
  },
);

// The touch fixture installs a simulated frame clock for paired taps. Keep
// this entire keyboard path on the browser clock, including the winning key.
nativeTest(
  'keyboard and assistive users can continue without changing the drag contract',
  async ({ page }) => {
    const cells = await start(page, 0, true);
    await page.locator(`[data-cell-index="${cells.at(-1)!}"]`).press('c');
    await expect(slider(page)).toHaveAttribute('data-disabled', 'false');
    const fallback = page.getByRole('button', { name: 'Reveal the room' });
    await expect(fallback).toHaveCount(1);
    await fallback.focus();
    await expect(fallback).toBeFocused();
    await page.keyboard.press('Enter');
    const next = page.getByRole('button', { name: 'Next level', exact: true });
    // The action is mounted only after the last landing. Check the two
    // animation stages separately from focus transfer, on the real frame clock.
    await expect(track(page)).toHaveAttribute(
      'data-state',
      /^(confirmed|resting)$/,
    );
    await expect(track(page)).toHaveAttribute('data-state', 'resting');
    await expect(next).toBeVisible();
    await expect(next).toBeFocused();
    await next.press('Enter');
    await expect(page.getByRole('grid')).toHaveAttribute(
      'aria-label',
      /Puzzle level 2,/,
      { timeout: roomDuration + 3000 },
    );
  },
);

// Missing or slow artwork must never expose the next puzzle while scrubbing.
async function withoutRoomArt(page: Page) {
  // Vite also imports the image URL as a JS module. Fail only the image.
  await page.route(/\/living(?:-[^/]+)?\.avif(?:\?.*)?$/, (route) =>
    route.request().resourceType() === 'image'
      ? route.fulfill({ contentType: 'image/avif', body: 'invalid AVIF' })
      : route.continue(),
  );
}
async function fieldState(page: Page) {
  return page
    .getByRole('grid')
    .locator('.cell')
    .evaluateAll((cells) =>
      cells.map((cell) => {
        const style = getComputedStyle(cell);
        const { x, y, width, height } = cell.getBoundingClientRect();
        return [
          cell.getAttribute('data-region'),
          style.backgroundColor,
          style.backgroundImage,
          style.backgroundPosition,
          style.opacity,
          style.visibility,
          style.transform,
          x,
          y,
          width,
          height,
        ];
      }),
    );
}

test('without room art the solved field stays intact until Next level', async ({
  page,
  isMobile,
}) => {
  await withoutRoomArt(page);
  await win(page, isMobile, 0, true);
  const old = await fieldState(page);
  const preview = page.locator('.board-transition-new-layer');
  await expect(preview).toHaveCount(1);
  const bounds = (await track(page).boundingBox())!;
  const thumb = (await slider(page).boundingBox())!;
  const start = thumb.x + thumb.width / 2;
  const y = thumb.y + thumb.height / 2;
  await page.mouse.move(start, y);
  await page.mouse.down();
  for (const fraction of [0.08, 0.2, 0.5, 0.8, 1, 0.45, 0]) {
    await page.mouse.move(start + (bounds.width - thumb.width) * fraction, y, {
      steps: 5,
    });
    await expect(slider(page)).toHaveAttribute(
      'data-progress',
      String(Math.round(fraction * 100)),
    );
    expect(await fieldState(page)).toEqual(old);
    await expect(preview).toBeHidden();
    await expect(
      page.getByRole('grid').locator('.live-cat:visible'),
    ).toHaveCount(5);
  }
  await page.mouse.up();
  await rollYarn(page);
  await expect(track(page)).toHaveAttribute('data-state', 'resting');
  expect(await fieldState(page)).toEqual(old);
  await expect(preview).toBeHidden();
  await continueFromRoom(page);
  await expect(page.getByRole('grid')).toHaveAccessibleName(/^Puzzle level 2,/);
});

test('without room art a short drag rolls back without repainting cells', async ({
  page,
  isMobile,
}) => {
  await withoutRoomArt(page);
  await win(page, isMobile, 0, true);
  const old = await fieldState(page);
  await rollYarn(page, 0.6, false);
  expect(await fieldState(page)).toEqual(old);
  await page.mouse.up();
  await expect(track(page)).toHaveAttribute('data-state', 'returning');
  await expect(slider(page)).toHaveAttribute('data-progress', '0');
  await expect(track(page)).toHaveAttribute('data-state', 'idle');
  expect(await fieldState(page)).toEqual(old);
  await expect(page.getByRole('grid')).toHaveAccessibleName(/^Puzzle level 1,/);
});

test('a late room catches up to the held slider on the original tiles', async ({
  page,
  isMobile,
}) => {
  let resume!: () => void;
  const pending = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route(/\/living(?:-[^/]+)?\.avif(?:\?.*)?$/, async (route) => {
    if (route.request().resourceType() === 'image') await pending;
    await route.continue();
  });
  try {
    await win(page, isMobile, 0, true);
    const old = await fieldState(page);
    const room = page.locator('.room-reveal');
    await rollYarn(page, 0.43, false);
    expect(await fieldState(page)).toEqual(old);
    await expect(page.locator('.board-transition-new-layer')).toBeHidden();
    resume();
    await expect(room).toHaveAttribute('data-progress', '43');
    expect(await fieldState(page)).toEqual(old);
    await expect(room).toHaveAttribute('data-arrivals', 'waiting');
    await page.mouse.up();
    await expect(room).toHaveAttribute('data-progress', '0');
    expect(await fieldState(page)).toEqual(old);
    await expect(
      page.getByRole('grid').locator('.live-cat:visible'),
    ).toHaveCount(5);
  } finally {
    resume();
  }
});

nativeTest(
  'a fast release uses the final pointer position when the last move is missing',
  async ({ page }) => {
    const cells = await start(page, 0, true, true);
    await page.locator(`[data-cell-index="${cells.at(-1)!}"]`).press('c');
    const room = page.locator('.room-reveal');
    await expect(room).toHaveAttribute('data-progress', '0');
    await rollYarn(page, 0.09, false);
    await expect(room).toHaveAttribute('data-progress', '9');

    const handle = slider(page);
    const bounds = (await track(page).boundingBox())!;
    const thumb = (await handle.boundingBox())!;
    await handle.evaluate((el) => {
      window.addEventListener(
        'pointermove',
        (e) => e.stopImmediatePropagation(),
        {
          capture: true,
          once: true,
        },
      );
      // Sample after React handles pointerup, before the settling animation.
      window.addEventListener(
        'pointerup',
        () =>
          el.setAttribute('data-at-release', el.getAttribute('data-progress')!),
        { once: true },
      );
    });
    await page.mouse.move(
      bounds.x + thumb.width / 2 + (bounds.width - thumb.width) * 0.91,
      thumb.y + thumb.height / 2,
    );
    await expect(handle).toHaveAttribute('data-progress', '9');
    await page.mouse.up();
    await expect(handle).toHaveAttribute('data-at-release', '91');
    await expect(room).toHaveAttribute('data-arrivals', 'resting', {
      timeout: 8000,
    });
    await expect(track(page)).toHaveAttribute('data-state', 'resting');
    await expect(page.getByRole('grid')).toHaveAccessibleName(
      /^Puzzle level 1,/,
    );
    await expect(
      page.getByRole('button', { name: 'Next level' }),
    ).toBeVisible();
  },
);

test('completed drag holds at the endpoint before the dock morphs back', async ({
  page,
  isMobile,
}) => {
  await win(page, isMobile, 0, true);
  await expect(page.locator('.room-reveal')).toHaveAttribute(
    'data-progress',
    '0',
  );
  const bounds = (await track(page).boundingBox())!;
  const thumb = (await slider(page).boundingBox())!;
  const x = thumb.x + thumb.width / 2,
    y = thumb.y + thumb.height / 2,
    travel = bounds.width - thumb.width;

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + travel * 0.9, y, { steps: 12 });
  await expect(slider(page)).toHaveAttribute('data-progress', '90');
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 1,/,
  );

  await page.evaluate(() => {
    const slide = document.querySelector<HTMLElement>(
      '[data-testid="next-level-slide"]',
    )!;
    const board = document.querySelector<HTMLElement>('.board-stage')!;
    const timeline: Array<{
      state: string | null;
      time: number;
      progress: number;
    }> = [];
    const samples: Array<{
      state: string | null;
      slider: number;
      board: number;
      transform: string;
    }> = [];
    const snapshot = () => ({
      state: slide.dataset.state ?? null,
      time: performance.now(),
      progress: Number(
        getComputedStyle(slide).getPropertyValue('--slide-progress'),
      ),
    });
    timeline.push(snapshot());
    const observer = new MutationObserver(() => timeline.push(snapshot()));
    observer.observe(slide, {
      attributes: true,
      attributeFilter: ['data-state'],
    });
    const sample = () => {
      if (!slide.isConnected) return;
      const style = getComputedStyle(slide);
      samples.push({
        state: slide.dataset.state ?? null,
        slider: Number(style.getPropertyValue('--slide-progress')),
        board:
          Number(board.querySelector('canvas')?.dataset.progress ?? 0) / 100,
        transform: style.transform,
      });
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    (window as any).__slideTimeline = timeline;
    (window as any).__slideSamples = samples;
    (window as any).__slideObserver = observer;
  });

  await page.mouse.up();
  await continueFromRoom(page);
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 2,/,
  );
  // The handoff is intentionally only 400ms. On slower WebKit CI the
  // level-label assertion above can outlive that window, so verify the
  // transient phase from the timeline we started before pointerup instead of
  // racing a post-transition DOM assertion.
  await expect(track(page)).toHaveCount(0);
  await expect(page.locator('.action-dock')).not.toHaveClass(/is-handoff/);
  await expect(page.locator('.action-row')).toBeVisible();
  await expect(page.locator('.action-row')).toHaveCSS('opacity', '1');

  const recorded = await page.evaluate(() => {
    (window as any).__slideObserver?.disconnect();
    return {
      timeline: (window as any).__slideTimeline as Array<{
        state: string | null;
        time: number;
        progress: number;
      }>,
      samples: (window as any).__slideSamples as Array<{
        state: string | null;
        slider: number;
        board: number;
        transform: string;
      }>,
    };
  });
  const confirmed = recorded.timeline.find(
    (item) => item.state === 'confirmed',
  );
  const handoff = recorded.timeline.find((item) => item.state === 'handoff');

  expect(recorded.timeline.some((item) => item.state === 'settling')).toBe(
    true,
  );
  expect(confirmed?.progress).toBe(1);
  expect(handoff).toBeTruthy();
  expect(handoff!.time - confirmed!.time).toBeGreaterThanOrEqual(120);
  // Safari must retain the slider's vertical centering while the dock morphs
  // back into buttons. A scale-only transform has zero vertical translation
  // and produces a visible jump during handoff.
  const handoffSample = recorded.samples.find(
    (sample) => sample.state === 'handoff',
  );
  expect(handoffSample).toBeTruthy();
  const matrix = handoffSample!.transform.match(
    /^matrix\(([^,]+), [^,]+, [^,]+, [^,]+, [^,]+, ([^)]+)\)$/,
  );
  expect(matrix).toBeTruthy();
  expect(Math.abs(Number(matrix![2]))).toBeGreaterThan(1);

  const settlingSamples = recorded.samples.filter(
    (sample) => sample.state === 'settling',
  );
  expect(settlingSamples.length).toBeGreaterThan(0);
  for (const sample of settlingSamples)
    expect(Math.abs(sample.slider - sample.board)).toBeLessThan(0.006);
});

test('tap, edge clicks, short drags, backtracking and extra keys cannot advance', async ({
  page,
  isMobile,
}) => {
  await win(page, isMobile);
  await slider(page).click();
  const bounds = (await track(page).boundingBox())!;
  await page.mouse.click(
    bounds.x + bounds.width - 12,
    bounds.y + bounds.height / 2,
  );
  for (const key of ['Enter', 'Space', 'ArrowRight', 'End']) {
    await slider(page).focus();
    await page.keyboard.press(key);
  }
  await slideToNext(page, 0.79);
  await expect(slider(page)).toHaveAttribute('data-progress', '0');
  await page.waitForTimeout(350);
  await slideToNext(page, 0.9, false);
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 1,/,
  );
  const draggedHandle = (await slider(page).boundingBox())!;
  await page.mouse.move(
    bounds.x +
      draggedHandle.width / 2 +
      (bounds.width - draggedHandle.width) * 0.4,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.up();
  await expect(slider(page)).toHaveAttribute('data-progress', '0');
  await page.waitForTimeout(350);
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 1,/,
  );
  await slideToNext(page, 0.81);
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 2,/,
  );
});

for (const interrupt of ['cancel', 'lost-capture', 'blur', 'resize'] as const) {
  test(`an interrupted drag (${interrupt}) resets and the next drag still works`, async ({
    page,
    isMobile,
  }) => {
    await win(page, isMobile);
    await slider(page).evaluate((el) => {
      el.addEventListener(
        'pointerdown',
        (event) => {
          (el as HTMLElement).dataset.testPointerId = String(
            (event as PointerEvent).pointerId,
          );
        },
        { once: true },
      );
    });
    await slideToNext(page, 0.5, false);
    await expect(track(page)).toHaveAttribute('data-state', 'dragging');
    if (interrupt === 'resize') {
      const size = page.viewportSize()!;
      await page.setViewportSize({
        width: size.width + 15,
        height: size.height,
      });
    } else if (interrupt === 'blur')
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    else
      await slider(page).evaluate(
        (el, type) =>
          el.dispatchEvent(
            new PointerEvent(type, {
              pointerId: Number((el as HTMLElement).dataset.testPointerId),
              bubbles: true,
            }),
          ),
        interrupt === 'cancel' ? 'pointercancel' : 'lostpointercapture',
      );
    if (interrupt === 'resize')
      await expect(track(page)).toHaveAttribute('data-state', 'idle');
    else {
      await expect(track(page)).toHaveAttribute('data-state', 'returning');
      await expect(track(page)).toHaveAttribute('data-state', 'idle');
    }
    await page.mouse.up();
    await expect(slider(page)).toHaveAttribute('data-progress', '0');
    await expect(page.getByRole('grid')).toHaveAttribute(
      'aria-label',
      /Puzzle level 1,/,
    );
    await slideToNext(page);
    await expect(page.getByRole('grid')).toHaveAttribute(
      'aria-label',
      /Puzzle level 2,/,
    );
  });
}

test('a native touch drag reveals a room and waits for a separate tap', async ({
  page,
  browserName,
  isMobile,
}) => {
  test.skip(
    browserName !== 'chromium' || !isMobile,
    'Native touch movement uses Chromium CDP; WebKit runs the pointer contract',
  );
  await win(page, true);
  const thumb = (await slider(page).boundingBox())!,
    bounds = (await track(page).boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const x = thumb.x + thumb.width / 2,
    y = thumb.y + thumb.height / 2;
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y, id: 1 }],
  });
  for (let i = 1; i <= 10; i++)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: x + (bounds.width - thumb.width) * i * 0.09, y: y + 14, id: 1 },
      ],
    });
  await expect(track(page)).toHaveAttribute('data-state', 'dragging');
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 1,/,
  );
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await page.getByRole('button', { name: 'Next level', exact: true }).tap();
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 2,/,
  );
  await cdp.detach();
});

test('slow generation keeps the solved board; failure retries from the finished room without duplicate requests', async ({
  page,
  isMobile,
}) => {
  const template = getLevel(24);
  await page.addInitScript(() => {
    (window as any).__workerCalls = 0;
    class TestWorker {
      onmessage: any;
      onerror: any;
      postMessage() {
        (window as any).__workerCalls++;
        (window as any).__worker = this;
      }
      terminate() {}
    }
    // Stall only level generation. Keep the actual room animation running.
    window.Worker = new Proxy(window.Worker, {
      construct(Worker, args) {
        return String(args[0]).includes('levelWorker')
          ? new TestWorker()
          : Reflect.construct(Worker, args);
      },
    });
  });
  await win(page, isMobile, 23);
  await slideToNext(page);
  await expect(track(page)).toHaveAttribute('data-state', 'loading');
  await expect(track(page)).toContainText('Preparing');
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 24,/,
  );
  await expect(page.locator('.board-stage')).not.toHaveClass(/level-leaving/);
  await expect(page.locator('.board .cat-face')).toHaveCount(8);
  await slider(page).dispatchEvent('pointerup', {
    pointerId: 1,
    clientX: 10000,
    clientY: 0,
  });
  expect(await page.evaluate(() => (window as any).__workerCalls)).toBe(1);
  await page.evaluate(() =>
    (window as any).__worker.onmessage({
      data: { error: 'temporary test failure' },
    }),
  );
  await expect(track(page)).toHaveAttribute('data-state', 'error');
  await expect(slider(page)).toHaveAttribute('data-disabled', 'true');
  await page
    .getByRole('button', { name: 'Retry next level', exact: true })
    .click();
  await expect(track(page)).toHaveAttribute('data-state', 'loading');
  expect(await page.evaluate(() => (window as any).__workerCalls)).toBe(2);
  await page.evaluate(
    (level) => (window as any).__worker.onmessage({ data: { level } }),
    template,
  );
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 25,/,
  );
  await expect(page.locator('.board .cat-face, .board .mark-x')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Hint', exact: true }),
  ).toBeVisible();
});

test('small 10x10 victory fits and reduced motion removes transition delays', async ({
  page,
  isMobile,
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await win(page, isMobile, 34);
  await expect(page.getByRole('gridcell')).toHaveCount(100);
  for (const item of [
    track(page),
    slider(page),
    page.getByRole('grid'),
    page.locator('.completion-summary'),
  ]) {
    const b = (await item.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(321);
    expect(b.y + b.height).toBeLessThanOrEqual(569);
  }
  const b = (await slider(page).boundingBox())!;
  const compactTrack = (await track(page).boundingBox())!;
  const compactButton = (await page
    .locator('.action-row button')
    .first()
    .boundingBox())!;
  expect(b.width).toBeGreaterThanOrEqual(44);
  expect(b.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(b.width - b.height)).toBeLessThanOrEqual(4);
  expect(compactTrack.height).toBeCloseTo(compactButton.height, 0);
  expect(b.height).toBeCloseTo(compactTrack.height, 0);
  await expect(slider(page)).toHaveCSS('transition-duration', '0s');
  await expect(
    page.locator('.board .celebrating-cat .cat-idle-body').first(),
  ).toHaveCSS('animation-name', 'none');
  await page.screenshot({
    path: testInfo.outputPath('small-10x10-slide.png'),
    fullPage: true,
  });
});

for (const mode of ['unsupported', 'stalled'] as const) {
  nativeTest(
    `room stays playable when background drawing is ${mode}`,
    async ({ page }) => {
      await page.addInitScript((condition) => {
        if (condition === 'unsupported') {
          Object.defineProperty(window, 'OffscreenCanvas', {
            value: undefined,
          });
          return;
        }
        window.Worker = new Proxy(window.Worker, {
          construct(Worker, args) {
            if (!String(args[0]).includes('roomWorker'))
              return Reflect.construct(Worker, args);
            return {
              postMessage() {},
              terminate() {
                document.documentElement.dataset.stoppedRoom = 'true';
              },
            };
          },
        });
      }, mode);
      const cells = await start(page, 13, true, true);
      await page.locator(`[data-cell-index="${cells.at(-1)!}"]`).press('c');
      const room = page.locator('.room-reveal');
      await expect(room).toHaveAttribute('data-progress', '0');
      await rollYarn(page, 0.52, false);
      await expect(room).toHaveAttribute('data-progress', '52');
      if (
        mode === 'stalled' &&
        (await page.evaluate(
          () =>
            typeof OffscreenCanvas !== 'undefined' &&
            typeof OffscreenCanvas.prototype.transferToImageBitmap ===
              'function',
        ))
      )
        await expect(page.locator('html')).toHaveAttribute(
          'data-stopped-room',
          'true',
        );
      await page.mouse.up();
      await expect(room).toHaveAttribute('data-progress', '0');
      await rollYarn(page);
      await expect(room).toHaveAttribute('data-arrivals', 'resting', {
        timeout: 8000,
      });
      const painted = await room.evaluate((el: HTMLCanvasElement) => {
        const ctx = el.getContext('2d')!;
        return ctx.getImageData(el.width / 2, el.height / 2, 1, 1).data[3];
      });
      expect(painted).toBeGreaterThan(0);
      await continueFromRoom(page);
      await expect(page.getByRole('grid')).toHaveAccessibleName(
        /^Puzzle level 15,/,
      );
    },
  );
}

nativeTest(
  'local room releases full-size artwork after resize and landing',
  async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() =>
      Object.defineProperty(window, 'OffscreenCanvas', { value: undefined }),
    );
    await page.setViewportSize({ width: 430, height: 776 });
    const cells = await start(page, 13, true, true);
    await page.locator(`[data-cell-index="${cells.at(-1)!}"]`).press('c');
    const room = page.locator('.room-reveal');
    await expect(room).toHaveAttribute('data-progress', '0');
    const scratch = await room.evaluateHandle((display: HTMLCanvasElement) => {
      const seen = new Set<HTMLCanvasElement>();
      HTMLCanvasElement.prototype.getContext = new Proxy(
        HTMLCanvasElement.prototype.getContext,
        {
          apply(fn, canvas: HTMLCanvasElement, args) {
            if (
              canvas !== display &&
              !canvas.isConnected &&
              display.width > 0 &&
              canvas.width === display.width &&
              canvas.height === display.height
            )
              seen.add(canvas);
            return Reflect.apply(fn, canvas, args);
          },
        },
      );
      return seen;
    });
    const active = () =>
      scratch.evaluate(
        (s) => Array.from(s).filter((c) => c.width * c.height > 0).length,
      );
    await rollYarn(page, 0.56, false);
    await expect(room).toHaveAttribute('data-progress', '56');
    expect(await active()).toBe(1);
    // Keep the pointer down. A deep rewind should also release both
    // room layers when the gesture has not been cancelled.
    const track = (await page.getByTestId('next-level-slide').boundingBox())!;
    const thumb = (await page.locator('.slide-handle').boundingBox())!;
    const move = (fraction: number) =>
      page.mouse.move(
        track.x + thumb.width / 2 + (track.width - thumb.width) * fraction,
        thumb.y + thumb.height / 2,
      );
    await move(1);
    await expect(room).toHaveAttribute('data-progress', '100');
    expect(await active()).toBe(2);
    await move(0.18);
    await expect(room).toHaveAttribute('data-progress', '18');
    expect(await active()).toBe(0);
    await move(0.56);
    await expect(room).toHaveAttribute('data-progress', '56');
    expect(await active()).toBe(1);
    // A cancelled reveal must not pin the sunlight layer at rest.
    await page.mouse.up();
    await expect(room).toHaveAttribute('data-progress', '0');
    await expect.poll(active).toBe(0);
    await rollYarn(page, 0.56, false);
    await expect(room).toHaveAttribute('data-progress', '56');
    expect(await active()).toBe(1);
    const original = await room.evaluate((c: HTMLCanvasElement) => c.width);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.mouse.up();
    await expect(room).toHaveAttribute('data-progress', '0');
    await expect
      .poll(() => room.evaluate((c: HTMLCanvasElement) => c.width))
      .not.toBe(original);
    await expect.poll(active).toBe(0);
    await rollYarn(page);
    await expect(room).toHaveAttribute('data-arrivals', 'resting', {
      timeout: 8000,
    });
    expect(await active()).toBe(0);
    expect(await scratch.evaluate((s) => s.size)).toBeGreaterThanOrEqual(3);
    await scratch.dispose();
  },
);
