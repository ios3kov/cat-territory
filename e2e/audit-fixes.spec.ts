import { test, expect, type Page } from '@playwright/test';
import { levelData } from './helpers/generatedLevel';

const first = levelData(0);

test.use({ reducedMotion: 'reduce' });

async function start(page: Page) {
  await page.addInitScript(
    ({ level, cacheKey }) => {
      localStorage.setItem('cat-territory-progress-migrated-v3', '1');
      localStorage.setItem('cat-territory-current-level-v3', '0');
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
      localStorage.setItem('cat-territory-auto-x-v1', 'off');
      localStorage.setItem('cat-territory-sound-enabled-v1', '0');
      localStorage.setItem(cacheKey, JSON.stringify(level));
    },
    { level: first.level, cacheKey: first.cacheKey },
  );
  await page.goto('/');
  await expect(page.getByRole('grid')).toBeVisible();
}

async function holdNativeRelease(page: Page) {
  await page.addInitScript(() => {
    const control = {
      held: false,
      release: undefined as (() => void) | undefined,
    };
    Object.assign(window, { ownedLeaseControl: control });
    const request = navigator.locks.request.bind(navigator.locks);
    Object.defineProperty(Object.getPrototypeOf(navigator.locks), 'request', {
      configurable: true,
      value: (
        name: string,
        options: LockOptions,
        callback: LockGrantedCallback,
      ) =>
        request(name, options, (lock) => {
          const result = callback(lock);
          if (name !== 'cat-territory-active-game-v1' || !lock) return result;
          // Delay actual native release after the game's save and unmount.
          return Promise.resolve(result).then(
            () =>
              new Promise<void>((resolve) => {
                control.held = true;
                control.release = resolve;
              }),
          );
        }),
    });
  });
}

for (const input of ['keyboard', 'double-tap'] as const) {
  for (const delay of [0, 300, 500]) {
    test(`F01 keeps valid moves during wrong-cat feedback: ${input}, ${delay}ms`, async ({
      page,
      isMobile,
    }) => {
      await start(page);
      await page.clock.install();
      await page.clock.pauseAt(new Date(Date.now() + 100));
      for (const cell of first.solutionCells.slice(0, 2))
        await page.locator(`[data-cell-index="${cell}"]`).press('c');
      await page.clock.runFor(300);
      const wrong = first.wrongCell;
      const cell = page.locator(`[data-cell-index="${wrong}"]`);
      if (input === 'keyboard') await cell.press('c');
      else {
        if (isMobile) await cell.tap();
        else await cell.click();
        await page.clock.runFor(100);
        if (isMobile) await cell.tap();
        else await cell.click();
      }
      await expect(cell).toHaveClass(/mistake-cell/);
      await expect(cell.locator('.cat-face')).toHaveCount(1);
      if (delay) await page.clock.runFor(delay);
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      const saved = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!),
        first.sessionKey,
      );
      expect(saved.board.filter((value: number) => value === 2)).toHaveLength(
        2,
      );
      expect(saved.board[wrong]).toBe(0);
      expect(saved.history).toHaveLength(2);
      expect(saved.mistakes).toBe(1);
      await page.reload();
      await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(2);
      await expect(
        page.getByRole('img', { name: '1 of 3 mistakes' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
    });
  }
}

test('F02 transfers unsaved moves before another tab can edit', async ({
  page,
  context,
}) => {
  await start(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Play here' })).toBeVisible();
  await expect(other.getByRole('grid')).toHaveCount(0);
  // Freeze the debounce so only the handoff flush can preserve this move.
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 100));
  await page
    .locator(`[data-cell-index="${first.solutionCells[0]}"]`)
    .press('c');
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await other.getByRole('button', { name: 'Play here' }).click();
  await expect(other.getByRole('grid')).toBeVisible();
  await expect(other.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await expect(page.getByRole('grid')).toHaveCount(0);
  await other.locator(`[data-cell-index="${first.wrongCell}"]`).press('Space');
  await other.clock.runFor(350);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.getByRole('button', { name: 'Play here' }).click();
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await expect(
    page.locator(`[data-cell-index="${first.wrongCell}"]`),
  ).toHaveAttribute('aria-label', /marked X/);
  await expect(other.getByRole('grid')).toHaveCount(0);
});

test('F02 retries a claim requested while another claim is pending', async ({
  page,
  context,
}) => {
  await start(page);
  const other = await context.newPage();
  await other.addInitScript(() => {
    const signal = 'cat-territory-tab-transfer-v1';
    const control = {
      arm: false,
      held: false,
      settled: false,
      storageReleased: false,
      channelReleased: false,
      resume: undefined as (() => void) | undefined,
    };
    Object.assign(window, { ownershipClaimControl: control });
    const lockPrototype = Object.getPrototypeOf(navigator.locks);
    const request = navigator.locks.request.bind(navigator.locks);
    Object.defineProperty(lockPrototype, 'request', {
      configurable: true,
      value: (
        name: string,
        options: LockOptions,
        callback: LockGrantedCallback,
      ) => {
        let delayed = false;
        const native = request(name, options, (lock) => {
            if (
              name === 'cat-territory-active-game-v1' &&
              control.arm &&
              !lock
            ) {
              control.arm = false;
              control.held = true;
              delayed = true;
              // Keep the real native null result; only delay its delivery.
              return new Promise((resolve) => {
                control.resume = () => resolve(callback(lock));
              });
            }
            return callback(lock);
          }),
          settled = () => {
            if (delayed) control.settled = true;
          };
        void native.then(settled, settled);
        return native;
      },
    });
    window.BroadcastChannel = new Proxy(BroadcastChannel, {
      construct(target, args, newTarget) {
        const channel = Reflect.construct(
          target,
          args,
          newTarget,
        ) as BroadcastChannel;
        if (channel.name === signal)
          channel.addEventListener('message', (event) => {
            if (event.data?.type === 'released') control.channelReleased = true;
          });
        return channel;
      },
    });
    window.addEventListener('storage', (event) => {
      if (
        event.key === signal &&
        event.newValue &&
        JSON.parse(event.newValue).type === 'released'
      )
        control.storageReleased = true;
    });
  });
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Play here' })).toBeVisible();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 100));
  await page
    .locator(`[data-cell-index="${first.solutionCells[0]}"]`)
    .press('c');
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await other.evaluate(() => {
    const control = Reflect.get(window, 'ownershipClaimControl');
    control.arm = true;
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    );
  });
  await expect
    .poll(() =>
      other.evaluate(() => Reflect.get(window, 'ownershipClaimControl').held),
    )
    .toBe(true);
  const frozen = await other.evaluate(() => Date.now());
  await other.getByRole('button', { name: 'Play here' }).click();
  await expect
    .poll(() =>
      other.evaluate(() => {
        const control = Reflect.get(window, 'ownershipClaimControl');
        return [control.storageReleased, control.channelReleased];
      }),
    )
    .toEqual([true, true]);
  await expect(page.getByRole('grid')).toHaveCount(0);
  // The explicit native queue can acquire while the old passive callback waits.
  await expect(other.getByRole('grid')).toBeVisible();
  await expect(other.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  const saved = await other.evaluate(
    (key) => localStorage.getItem(key),
    first.sessionKey,
  );
  await other.evaluate(() =>
    Reflect.get(window, 'ownershipClaimControl').resume(),
  );
  // Clock stays frozen: neither the 150ms retry nor the 280ms save can help.
  await expect(other.getByRole('grid')).toBeVisible();
  await expect(other.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await expect
    .poll(() =>
      other.evaluate(
        () => Reflect.get(window, 'ownershipClaimControl').settled,
      ),
    )
    .toBe(true);
  expect(
    await other.evaluate((key) => localStorage.getItem(key), first.sessionKey),
  ).toBe(saved);
  expect(
    await other.evaluate(async () =>
      (await import('/src/gameOwnership.ts')).hasGameOwnership(),
    ),
  ).toBe(true);
  expect(await other.evaluate(() => Date.now())).toBe(frozen);
  expect(
    await other.evaluate((key) => {
      return JSON.parse(localStorage.getItem(key)!).board;
    }, first.sessionKey),
  ).toContain(2);
  const locks = await other.evaluate(() => navigator.locks.query());
  expect(
    locks.held?.filter((lock) => lock.name === 'cat-territory-active-game-v1'),
  ).toHaveLength(1);
  expect(locks.pending).toHaveLength(0);
  await expect(page.getByRole('grid')).toHaveCount(0);
});

test('F02 two queued takeovers finish without leaving an old waiter', async ({
  page,
  context,
}) => {
  await holdNativeRelease(page);
  await start(page);
  const second = await context.newPage();
  const third = await context.newPage();
  await second.addInitScript(() => {
    const signal = 'cat-territory-tab-transfer-v1';
    const observed = { channel: new Set<string>(), storage: new Set<string>() };
    Object.assign(window, { observedTakeovers: observed });
    window.BroadcastChannel = new Proxy(BroadcastChannel, {
      construct(target, args, newTarget) {
        const channel = Reflect.construct(
          target,
          args,
          newTarget,
        ) as BroadcastChannel;
        if (channel.name === signal)
          channel.addEventListener('message', ({ data }) => {
            if (data?.type === 'request') observed.channel.add(data.nonce);
          });
        return channel;
      },
    });
    window.addEventListener('storage', (event) => {
      if (event.key !== signal || !event.newValue) return;
      const data = JSON.parse(event.newValue);
      if (data.type === 'request') observed.storage.add(data.nonce);
    });
  });
  await second.goto('/');
  await third.goto('/');
  await expect(second.getByRole('button', { name: 'Play here' })).toBeVisible();
  await expect(third.getByRole('button', { name: 'Play here' })).toBeVisible();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 100));
  const frozen = await page.evaluate(() => Date.now());
  await page
    .locator(`[data-cell-index="${first.solutionCells[0]}"]`)
    .press('c');
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await second.getByRole('button', { name: 'Play here' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, 'ownedLeaseControl').held),
    )
    .toBe(true);
  await expect
    .poll(() =>
      second.evaluate(
        async () => (await navigator.locks.query()).pending?.length,
      ),
    )
    .toBe(1);
  await third.getByRole('button', { name: 'Play here' }).click();
  const thirdNonce = await third.evaluate(
    () =>
      JSON.parse(localStorage.getItem('cat-territory-tab-transfer-v1')!).nonce,
  );
  await expect
    .poll(() =>
      second.evaluate((nonce) => {
        const observed = Reflect.get(window, 'observedTakeovers');
        return [observed.channel.has(nonce), observed.storage.has(nonce)];
      }, thirdNonce),
    )
    .toEqual([true, true]);
  await expect
    .poll(() =>
      third.evaluate(
        async () =>
          (await navigator.locks.query()).pending?.filter(
            (lock) => lock.name === 'cat-territory-active-game-v1',
          ).length,
      ),
    )
    .toBe(2);
  await page.evaluate(() => Reflect.get(window, 'ownedLeaseControl').release());
  await expect(third.getByRole('grid')).toBeVisible();
  await expect(third.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  await expect(second.getByRole('grid')).toHaveCount(0);
  expect(await third.evaluate(() => Date.now())).toBe(frozen);
  await third.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect
    .poll(() =>
      second.evaluate(async () => {
        const locks = await navigator.locks.query();
        return { held: locks.held?.length, pending: locks.pending?.length };
      }),
    )
    .toEqual({ held: 0, pending: 0 });
  await expect(second.getByRole('grid')).toHaveCount(0);
  expect(
    await second.evaluate(async () =>
      (await import('/src/gameOwnership.ts')).hasGameOwnership(),
    ),
  ).toBe(false);
});

test('F02 hidden tab cancels its queued takeover before a late grant', async ({
  page,
  context,
}) => {
  await holdNativeRelease(page);
  await start(page);
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Play here' })).toBeVisible();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 100));
  const frozen = await page.evaluate(() => Date.now());
  await other.getByRole('button', { name: 'Play here' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, 'ownedLeaseControl').held),
    )
    .toBe(true);
  await expect
    .poll(() =>
      other.evaluate(
        async () => (await navigator.locks.query()).pending?.length,
      ),
    )
    .toBe(1);
  await other.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await navigator.locks.query()).pending?.length,
      ),
    )
    .toBe(0);
  await page.evaluate(() => Reflect.get(window, 'ownedLeaseControl').release());
  await expect
    .poll(() =>
      page.evaluate(async () => (await navigator.locks.query()).held?.length),
    )
    .toBe(0);
  await expect(other.getByRole('grid')).toHaveCount(0);
  expect(
    await other.evaluate(async () =>
      (await import('/src/gameOwnership.ts')).hasGameOwnership(),
    ),
  ).toBe(false);
  expect(await other.evaluate(() => Date.now())).toBe(frozen);
});

test('F02 releases ownership after closing the active tab', async ({
  page,
  context,
}) => {
  await start(page);
  await page
    .locator(`[data-cell-index="${first.solutionCells[0]}"]`)
    .press('c');
  await expect
    .poll(() =>
      page.evaluate((key) => localStorage.getItem(key), first.sessionKey),
    )
    .not.toBeNull();
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Play here' })).toBeVisible();
  await page.close();
  await other.getByRole('button', { name: 'Play here' }).click();
  await expect(other.getByRole('grid').locator('.live-cat')).toHaveCount(1);
});

test('F02 never writes saves without browser coordination', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'locks', { value: undefined }),
  );
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Please update your browser' }),
  ).toBeVisible();
  await expect(page.getByRole('grid')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) =>
        key.startsWith('cat-territory-session-'),
      ),
    ),
  ).toEqual([]);
});

test('F02 grants only one simultaneous startup', async ({ page, context }) => {
  const other = await context.newPage();
  await Promise.all([page.goto('/'), other.goto('/')]);
  await expect
    .poll(
      async () =>
        (await page.getByRole('grid').count()) +
        (await other.getByRole('grid').count()),
    )
    .toBe(1);
  await expect
    .poll(
      async () =>
        (await page.getByRole('button', { name: 'Play here' }).count()) +
        (await other.getByRole('button', { name: 'Play here' }).count()),
    )
    .toBe(1);
});

test('F02 re-reads the saved game after a cached-page lifecycle', async ({
  page,
  context,
}) => {
  await start(page);
  await page
    .locator(`[data-cell-index="${first.solutionCells[0]}"]`)
    .press('c');
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true }),
    ),
  );
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('grid').locator('.live-cat')).toHaveCount(1);
  // Freeze autosave. Both moves must be visible in the owning tab and
  // the handoff alone must transfer the second move back to the cached page.
  await other.clock.install();
  const now = await other.evaluate(() => Date.now());
  await other.clock.setFixedTime(now);
  await other.clock.pauseAt(now);
  await other.clock.setSystemTime(now);
  const second = other.locator(`[data-cell-index="${first.solutionCells[1]}"]`);
  await second.focus();
  await expect(second).toBeFocused();
  await second.press('c');
  await expect(other.getByRole('grid').locator('.live-cat')).toHaveCount(2);
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    ),
  );
  await expect(page.getByRole('grid')).toHaveCount(0);
  await page.getByRole('button', { name: 'Play here' }).click();
  await expect(page.getByRole('grid').locator('.live-cat')).toHaveCount(2);
});
