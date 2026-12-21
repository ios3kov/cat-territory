import { type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test, expect, ready, releaseName, goOffline } from './helpers/site';

const savedHint = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((candidate) =>
      candidate.startsWith('cat-territory-session-v3-'),
    );
    return key ? JSON.parse(localStorage.getItem(key)!).usedHint : false;
  });

test('update checks are cold-start plus six-hour foreground events without polling', async ({
  page,
  site,
}) => {
  const updaterSource = await readFile(
    resolve('src/serviceWorkerUpdates.ts'),
    'utf8',
  );
  expect(updaterSource).toContain(
    'const RESUME_CHECK_THROTTLE_MS = 6 * 60 * 60 * 1000;',
  );
  expect(updaterSource).not.toContain('PERIODIC_CHECK_MS');
  expect(updaterSource).not.toContain('window.setInterval');

  await page.addInitScript(() => {
    const originalUpdate = ServiceWorkerRegistration.prototype.update;
    (window as any).__swUpdateCalls = 0;
    (window as any).__swLastUpdateAt = 0;
    ServiceWorkerRegistration.prototype.update = function (...args) {
      (window as any).__swUpdateCalls += 1;
      (window as any).__swLastUpdateAt = Date.now();
      return originalUpdate.apply(this, args);
    };
  });

  await page.goto(site.url);
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 60000 });
  await ready(page);
  await expect
    .poll(() => page.evaluate(() => (window as any).__swUpdateCalls))
    .toBeGreaterThanOrEqual(1);

  const initial = await page.evaluate(() => ({
    calls: (window as any).__swUpdateCalls as number,
    checkedAt: (window as any).__swLastUpdateAt as number,
  }));

  await page.evaluate(({ checkedAt }) => {
    Date.now = () => checkedAt + 5 * 60 * 60 * 1000 + 59 * 60 * 1000;
    document.dispatchEvent(new Event('visibilitychange'));
  }, initial);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => (window as any).__swUpdateCalls)).toBe(
    initial.calls,
  );

  await page.evaluate(({ checkedAt }) => {
    Date.now = () => checkedAt + 6 * 60 * 60 * 1000 + 60 * 1000;
    document.dispatchEvent(new Event('visibilitychange'));
  }, initial);
  await expect
    .poll(() => page.evaluate(() => (window as any).__swUpdateCalls))
    .toBe(initial.calls + 1);
});

test('first visit supports offline reload and unopened screens', async ({
  page,
  context,
  site,
  browserName,
}) => {
  await page.goto(site.url);
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 60000 });
  await ready(page);
  expect(
    await page.evaluate(
      () =>
        new Promise<[number, number]>((resolve, reject) => {
          const image = new Image();
          image.onload = () =>
            resolve([image.naturalWidth, image.naturalHeight]);
          image.onerror = reject;
          image.src = document.querySelector<HTMLLinkElement>(
            'link[rel="apple-touch-icon"]',
          )!.href;
        }),
    ),
  ).toEqual([180, 180]);
  expect(
    await page.evaluate(async () => {
      const cache = await caches.open(
        (await caches.keys()).find((k) =>
          k.startsWith('cat-territory-release-'),
        )!,
      );
      return (await cache.match(new URL('/index.html', location.href).href))
        ?.redirected;
    }),
  ).toBe(true);
  await page.reload();
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 60000 });
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect.poll(() => savedHint(page)).toBe(true);
  await goOffline(context, site, browserName);
  await page.reload();
  await expect(page.getByRole('grid')).toBeVisible();
  expect(await savedHint(page)).toBe(true);
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.locator('.rules-modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Progress and achievements' }).click();
  await expect(page.locator('.achievements-modal')).toBeVisible();
});

test('new release activates automatically and restores in-progress gameplay', async ({
  page,
  context,
  site,
  browserName,
}) => {
  await page.goto(site.url);
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 60000 });
  await ready(page);
  const other = await context.newPage();
  await other.goto(site.url);
  await expect(other.getByRole('button', { name: 'Play here' })).toBeVisible();
  await expect(other.getByRole('grid')).toHaveCount(0);
  await ready(other);

  const changedCell = page.getByRole('gridcell').nth(0);
  await changedCell.click();
  await expect(changedCell.locator('.mark-x')).toHaveCount(1);
  await page.evaluate(async () => {
    localStorage.setItem('audit-progress', 'retained');
    await caches.open('unrelated-cache');
  });

  const nextRelease = await site.release('next');
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())!.update();
  });

  await expect
    .poll(() => releaseName(page), { timeout: 15_000 })
    .toBe(nextRelease);
  await expect
    .poll(() => releaseName(other), { timeout: 15_000 })
    .toBe(nextRelease);
  // The release marker is available before either tab acquires the game.
  // Wait for ownership to resolve before deciding which tab needs a transfer.
  const grid = page.getByRole('grid');
  const playHere = page.getByRole('button', { name: 'Play here' });
  await expect(grid.or(playHere)).toBeVisible();
  if (await playHere.isVisible()) await playHere.click();
  await expect(grid).toBeVisible({ timeout: 60000 });
  await expect(
    page.getByRole('gridcell').nth(0).locator('.mark-x'),
  ).toHaveCount(1);
  await expect(other.getByRole('grid')).toHaveCount(0);

  expect(
    await page.evaluate(() => localStorage.getItem('audit-progress')),
  ).toBe('retained');
  await expect
    .poll(async () =>
      (await page.evaluate(() => caches.keys())).filter((key) =>
        key.startsWith('cat-territory-release-'),
      ),
    )
    .toEqual(['cat-territory-release-' + nextRelease]);
  expect(await page.evaluate(() => caches.keys())).toContain('unrelated-cache');

  await other.close();
  await goOffline(context, site, browserName);
  await page.reload();
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(
    page.getByRole('gridcell').nth(0).locator('.mark-x'),
  ).toHaveCount(1);
  await page.getByRole('button', { name: 'Progress and achievements' }).click();
  await expect(page.locator('.achievements-modal')).toBeVisible();
});

test('installed update waits for an active pointer before reloading', async ({
  page,
  site,
}) => {
  await page.goto(site.url);
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 60000 });
  await ready(page);

  await page.evaluate(() => {
    window.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 77, bubbles: true }),
    );
  });
  const nextRelease = await site.release('next');
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())!.update();
  });
  await expect
    .poll(() =>
      page.evaluate(async () =>
        Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
      ),
    )
    .toBe(true);
  await page.waitForTimeout(1500);
  expect(await releaseName(page)).toBe(site.initialRelease);

  await page.evaluate(() => {
    window.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 77, bubbles: true }),
    );
  });
  await expect
    .poll(() => releaseName(page), { timeout: 15_000 })
    .toBe(nextRelease);
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 60000 });
});

test('incomplete update preserves the working offline release', async ({
  page,
  context,
  site,
  browserName,
}) => {
  await page.goto(site.url);
  await ready(page);
  const before = await page.evaluate(() => caches.keys());
  await site.release('broken', true);
  const status = await page.evaluate(async () => {
    const reg = (await navigator.serviceWorker.getRegistration())!;
    const result = new Promise<string>((resolve) =>
      reg.addEventListener(
        'updatefound',
        () => {
          const w = reg.installing!;
          w.addEventListener('statechange', () => {
            if (w.state === 'redundant' || w.state === 'installed')
              resolve(w.state);
          });
        },
        { once: true },
      ),
    );
    await reg.update();
    return result;
  });
  expect(status).toBe('redundant');
  expect(await page.evaluate(() => caches.keys())).toEqual(before);
  await goOffline(context, site, browserName);
  await page.reload();
  await expect(page.getByRole('grid')).toBeVisible();
  expect(await releaseName(page)).toBe(site.initialRelease);
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.locator('.rules-modal')).toBeVisible();
});
