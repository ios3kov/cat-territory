import assert from 'node:assert/strict';

async function cpu(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
}

// Profile the production renderer, without any sampling code in the shipped game.
export async function profileGameplay(browser, url, seed) {
  const { index, level } = seed;
  const { size } = level;
  const rendererCpuThrottle = 6;
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  try {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', {
      rate: rendererCpuThrottle,
    });
    await cdp.send('Performance.enable');
    await page.addInitScript(({ index, level, next }) => {
      const set = (key, value) =>
        localStorage.setItem('cat-territory-' + key, String(value));
      set('progress-migrated-v3', 1);
      set('current-level-v3', index);
      set('sound-enabled-v1', 0);
      set('gesture-coach-v3', 'done');
      set('generated-v5-' + index, JSON.stringify(level));
      set('generated-v5-' + (index + 1), JSON.stringify(next));
      const board = Array(level.size ** 2).fill(0);
      level.solution.slice(0, -1).forEach((column, row) => {
        board[row * level.size + column] = 2;
      });
      set(
        'session-v3-' + level.id,
        JSON.stringify({
          board,
          seconds: 40,
          history: [],
          mistakes: 0,
          usedHint: false,
        }),
      );
    }, seed);
    await page.goto(url);
    await page.waitForSelector('.board:not(.board-assembling)');
    await page.waitForTimeout(1200);
    const grid = page.getByRole('grid');
    const points = await grid.getByRole('gridcell').evaluateAll((cells) =>
      cells.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x + width / 2, y + height / 2];
      }),
    );
    assert.equal(points.length, size ** 2);
    const start = await cpu(cdp);
    for (let row = 0; row < 4; row++) {
      await page.mouse.move(...points[row * size]);
      await page.mouse.down();
      for (let col = 1; col < size; col++)
        await page.mouse.move(...points[row * size + col]);
      await page.mouse.up();
    }
    await page.waitForTimeout(470);
    const end = await cpu(cdp);
    const marks = await grid.locator('.mark-x').count();
    const gridElements = await grid.locator('*').count();
    assert.equal(marks, 4 * (size - 1), 'Swipe missed an empty tile');
    const last = (size - 1) * size + level.solution.at(-1);
    await grid.locator('[data-cell-index="' + last + '"]').press('c');
    const canvas = page.locator('.room-reveal');
    await page.waitForSelector('.slide-handle[data-disabled="false"]');
    await page.waitForSelector('.room-reveal[data-progress="0"]');
    await page.waitForTimeout(700);
    const thumb = await page.locator('.slide-handle').boundingBox();
    const track = await page.getByTestId('next-level-slide').boundingBox();
    const x = thumb.x + thumb.width / 2,
      y = thumb.y + thumb.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    // Keep the phase boundary on the browser clock. Polling from Node can
    // miss the first jumps on a busy renderer.
    const timeline = await canvas.evaluateHandle((el) => {
      const phases = { drag: [], cats: [], presentations: [], bitmaps: 0 };
      // Browser callbacks can outnumber delivered frames. Sample only the
      // visible canvas, never the painter's private textures.
      const ctx = el.getContext('2d');
      const clear = ctx.clearRect;
      const draw = ctx.drawImage;
      let painted = false;
      ctx.clearRect = function (...args) {
        painted = true;
        return clear.apply(this, args);
      };
      ctx.drawImage = function (...args) {
        if (args[0] instanceof ImageBitmap) phases.bitmaps++;
        return draw.apply(this, args);
      };
      let previous;
      function frame(now) {
        const phase = el.dataset.arrivals;
        if (previous !== undefined)
          phases[phase === 'waiting' ? 'drag' : 'cats'].push(now - previous);
        if (painted && phase !== 'waiting') phases.presentations.push(now);
        painted = false;
        previous = now;
        if (phase !== 'resting') requestAnimationFrame(frame);
        else {
          delete ctx.clearRect;
          delete ctx.drawImage;
        }
      }
      requestAnimationFrame(frame);
      return phases;
    });
    await page.mouse.move(x + 0.98 * (track.width - thumb.width), y, {
      steps: 48,
    });
    await page.mouse.up();
    await page.waitForSelector('.room-reveal[data-arrivals="resting"]');
    await page.evaluate(() => new Promise(requestAnimationFrame));
    const phases = await timeline.jsonValue();
    const pixels = await canvas.evaluate((el) => el.width);
    assert.deepEqual(errors, []);
    return {
      name: 'gameplay-level-' + (index + 1),
      gameplay: true,
      rendererCpuThrottle,
      workerCpuThrottle: 'not emulated',
      workerFrames: phases.bitmaps,
      pixels,
      marks,
      gridElements,
      swipeTaskMs: Math.round(1000 * (end.TaskDuration - start.TaskDuration)),
      swipeStylesMs: Math.round(
        1000 * (end.RecalcStyleDuration - start.RecalcStyleDuration),
      ),
      drag: summarize(phases.drag),
      cats: summarize(phases.cats),
      catPaints: summarize(
        phases.presentations
          .slice(1)
          .map((t, i) => t - phases.presentations[i]),
      ),
    };
  } finally {
    await page.close();
  }
}

function summarize(times) {
  assert.ok(times.length > 1, 'Missing animation frames');
  times.sort((a, b) => a - b);
  const total = times.reduce((a, b) => a + b);
  return {
    frames: times.length,
    durationMs: Math.round(total),
    fps: Number(((times.length * 1000) / total).toFixed(1)),
    p95Ms: Math.round(times[Math.ceil(0.95 * times.length) - 1]),
    slowFrames: times.filter((ms) => ms > 50).length,
  };
}
