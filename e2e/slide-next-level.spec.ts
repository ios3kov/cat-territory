import { expect, type Page } from '@playwright/test';
import { getLevel } from '../src/infiniteLevels';
import { duration as roomDuration } from '../src/room/jumps';
import { continueFromRoom, slideToNext } from './helpers/slide';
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

test('keyboard and assistive users can continue without changing the drag contract', async ({
  page,
  isMobile,
}) => {
  await win(page, isMobile);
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
});

// Retain the published diagonal transition when the room art cannot decode.
async function withoutRoomArt(page: Page) {
  // Vite also imports the image URL as a JS module. Fail only the image.
  await page.route(/\/living(?:-[^/]+)?\.avif(?:\?.*)?$/, (route) =>
    route.request().resourceType() === 'image'
      ? route.fulfill({ contentType: 'image/avif', body: 'invalid AVIF' })
      : route.continue(),
  );
}
test('without room art the slider keeps both boards aligned with an 8% scrub gap and no post-slide redraw', async ({
  page,
  isMobile,
}) => {
  await withoutRoomArt(page);
  await win(page, isMobile, 0, true);
  const oldLayer = page.locator('.board-transition-old-layer');
  const newLayer = page.locator('.board-transition-new-layer');
  const oldCells = oldLayer.locator('.cell');
  const newCells = newLayer.locator('.cell');
  await expect(newCells.first()).toHaveCount(1);

  const oldBoard = (await oldLayer.locator('.board-wrap').boundingBox())!;
  const newBoard = (await newLayer.locator('.board-wrap').boundingBox())!;
  for (const dimension of ['x', 'y', 'width', 'height'] as const)
    expect(newBoard[dimension]).toBeCloseTo(oldBoard[dimension], 0);

  const trackBounds = (await track(page).boundingBox())!;
  const thumbBounds = (await slider(page).boundingBox())!;
  const startX = thumbBounds.x + thumbBounds.width / 2;
  const y = thumbBounds.y + thumbBounds.height / 2;
  const travel = trackBounds.width - thumbBounds.width;

  const moveTo = async (fraction: number) => {
    await page.mouse.move(startX, y);
    await page.mouse.down();
    await page.mouse.move(startX + travel * fraction, y, { steps: 16 });
  };
  const reset = async () => {
    await page.mouse.move(startX, y, { steps: 10 });
    await page.mouse.up();
    await expect(slider(page)).toHaveAttribute('data-progress', '0');
    await page.waitForTimeout(350);
  };
  const opacity = async (locator: ReturnType<typeof oldCells.nth>) =>
    Number(
      await locator.evaluate((element) => getComputedStyle(element).opacity),
    );

  await moveTo(0.08);
  expect(await opacity(newCells.first())).toBeLessThan(0.05);
  await reset();

  await moveTo(0.2);
  expect(await opacity(oldCells.first())).toBeLessThan(0.05);
  expect(await opacity(oldCells.last())).toBeGreaterThan(0.95);
  expect(await opacity(newCells.first())).toBeGreaterThan(0.05);
  await reset();

  await moveTo(0.5);
  const oldOpacity = await oldCells.evaluateAll((cells) =>
    cells.map((cell) => Number(getComputedStyle(cell).opacity)),
  );
  const newOpacity = await newCells.evaluateAll((cells) =>
    cells.map((cell) => Number(getComputedStyle(cell).opacity)),
  );
  const size = Math.sqrt(oldOpacity.length);
  for (let row = 0; row < size; row++)
    for (let column = 0; column < size; column++) {
      const index = row * size + column;
      expect(oldOpacity[index] > 0.05 && newOpacity[index] > 0.05).toBe(false);
    }
  const transitionIndex = async (index: number) =>
    Number(
      await oldCells
        .nth(index)
        .evaluate((element) =>
          getComputedStyle(element).getPropertyValue('--transition-cell'),
        ),
    );
  expect(await transitionIndex(0)).toBeLessThan(
    await transitionIndex(size - 1),
  );
  expect(await transitionIndex(0)).toBeLessThan(await transitionIndex(size));
  expect(await transitionIndex(1)).toBeCloseTo(await transitionIndex(size), 5);
  expect(await opacity(oldCells.first())).toBeLessThan(
    await opacity(oldCells.last()),
  );
  await reset();

  await moveTo(0.8);
  expect(await opacity(oldCells.last())).toBeLessThan(0.05);
  expect(await opacity(newCells.first())).toBeGreaterThan(0.95);
  expect(await opacity(newCells.last())).toBeLessThan(0.95);
  await reset();

  await moveTo(1);
  expect(await opacity(oldCells.last())).toBeLessThan(0.05);
  expect(await opacity(newCells.last())).toBeGreaterThan(0.95);
  await reset();
});

test('without room art releasing below the threshold animates the slider and board back to zero', async ({
  page,
  isMobile,
}) => {
  await withoutRoomArt(page);
  await win(page, isMobile, 0, true);
  const oldCells = page.locator('.board-transition-old-layer .cell');
  const bounds = (await track(page).boundingBox())!;
  const thumb = (await slider(page).boundingBox())!;
  const x = thumb.x + thumb.width / 2,
    y = thumb.y + thumb.height / 2,
    travel = bounds.width - thumb.width;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + travel * 0.6, y, { steps: 12 });
  const draggedVisible = (
    await oldCells.evaluateAll((cells) =>
      cells.map((el) => Number(getComputedStyle(el).opacity)),
    )
  ).reduce((sum, opacity) => sum + opacity, 0);
  await page.mouse.up();
  await expect(track(page)).toHaveAttribute('data-state', 'returning');
  await expect(slider(page)).toHaveAttribute('data-progress', '0');
  await expect(track(page)).toHaveAttribute('data-state', 'idle');
  const restoredVisible = (
    await oldCells.evaluateAll((cells) =>
      cells.map((el) => Number(getComputedStyle(el).opacity)),
    )
  ).reduce((sum, opacity) => sum + opacity, 0);
  expect(restoredVisible).toBeGreaterThan(draggedVisible);
  await expect(page.getByRole('grid')).toHaveAttribute(
    'aria-label',
    /Puzzle level 1,/,
  );
});

test('completed drag holds at the endpoint before the dock morphs back', async ({
  page,
  isMobile,
}) => {
  await win(page, isMobile, 0, true);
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
        board: Number(
          board.hasAttribute('data-room-ready')
            ? Number(board.querySelector('canvas')?.dataset.progress ?? 0) / 100
            : getComputedStyle(board).getPropertyValue(
                '--level-transition-progress',
              ),
        ),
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
    window.Worker = TestWorker as any;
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
