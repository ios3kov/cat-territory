import { type BrowserContext, type Page } from '@playwright/test';
import { cp, readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { buildOfflineWorker } from '../scripts/build-offline-worker.mjs';
import {
  test,
  expect,
  ready,
  releaseName,
  goOffline,
  type Site,
} from './helpers/site';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as any;
    state.__f07Prepares = 0;
    state.__f07SaveVetoes = 0;
    state.__f07Reject = '';
    state.__f07AfterReady = '';
    state.__f07ReadyCount = 0;
    state.__f07Input = [];
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (
        (state.__f07Reject === 'session' &&
          key.startsWith('cat-territory-session-v3-')) ||
        (state.__f07Reject === 'backup' &&
          key.startsWith('cat-territory-session-recovery-v1-'))
      )
        throw new DOMException('Test storage refusal', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
    const postMessage = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (
      message: any,
      ...rest: any[]
    ) {
      (postMessage as any).call(this, message, ...rest);
      if (message?.type !== 'UPDATE_READY') return;
      state.__f07ReadyCount += 1;
      if (
        !state.__f07AfterReady ||
        sessionStorage.getItem('f07-after-ready-fired')
      )
        return;
      sessionStorage.setItem('f07-after-ready-fired', '1');
      if (state.__f07AfterReady === 'pointer')
        window.dispatchEvent(
          new PointerEvent('pointerdown', { pointerId: 91, bubbles: true }),
        );
      else if (state.__f07AfterReady === 'save') state.__f07Reject = 'session';
      else if (state.__f07AfterReady === 'hidden') {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          value: 'hidden',
        });
        document.dispatchEvent(new Event('visibilitychange'));
      }
    };
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'PREPARE_UPDATE') state.__f07Prepares += 1;
    });
    window.addEventListener('cat-territory:before-update', (event) => {
      queueMicrotask(() => {
        if (event.defaultPrevented) state.__f07SaveVetoes += 1;
      });
    });
    for (const type of ['pointerdown', 'pointerup', 'blur'])
      window.addEventListener(
        type,
        (event) => {
          state.__f07Input.push({
            type,
            window: event.target === window,
            trusted: event.isTrusted,
          });
        },
        true,
      );
  });
});

async function start(page: Page, site: Site) {
  await page.goto(site.url);
  await expect(page.getByRole('grid')).toBeVisible();
  await ready(page);
}
async function otherClient(context: BrowserContext, site: Site) {
  const other = await context.newPage();
  await other.goto(site.url);
  await ready(other);
  await expect(other.getByRole('button', { name: 'Play here' })).toBeVisible();
  return other;
}
async function update(page: Page) {
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())!.update();
  });
}
async function waiting(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(async () =>
        Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
      ),
    )
    .toBe(true);
}
async function controllerRelease(page: Page) {
  return page.evaluate(
    () =>
      new Promise<string | null>((resolve) => {
        const channel = new MessageChannel();
        const requestId = crypto.randomUUID();
        const timeout = setTimeout(() => {
          channel.port1.close();
          resolve(null);
        }, 1000);
        channel.port1.onmessage = ({ data }) => {
          if (data?.requestId !== requestId) return;
          clearTimeout(timeout);
          channel.port1.close();
          resolve(data.release ?? null);
        };
        navigator.serviceWorker.controller?.postMessage(
          { type: 'GET_RELEASE_INFO', protocol: 2, requestId },
          [channel.port2],
        );
      }),
  );
}
async function updated(page: Page, version: string) {
  await expect.poll(() => releaseName(page), { timeout: 20_000 }).toBe(version);
}
async function claim(page: Page) {
  const button = page.getByRole('button', { name: 'Play here' });
  const grid = page.getByRole('grid');
  await expect(grid.or(button).first()).toBeVisible();
  if (await button.isVisible()) await button.click();
  await expect(grid).toBeVisible();
}
async function releaseLatePointer(page: Page) {
  await page.evaluate(() =>
    window.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 91, bubbles: true }),
    ),
  );
}
async function digestTree(
  dir: string,
  base = dir,
): Promise<[string, string][]> {
  const entries: [string, string][] = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory()) entries.push(...(await digestTree(path, base)));
    else
      entries.push([
        path.slice(base.length + 1),
        createHash('sha256')
          .update(await readFile(path))
          .digest('hex'),
      ]);
  }
  return entries.sort(([a], [b]) => a.localeCompare(b));
}

test('initial offline fixture preserves every published byte and the release marker is idempotent', async ({
  site,
}, testInfo) => {
  expect(site.initialRelease).toMatch(/^[a-f0-9]{20}$/);
  const original = await digestTree(resolve('dist'));
  expect(await digestTree(testInfo.outputPath('releases/initial'))).toEqual(
    original,
  );
  const repeated = testInfo.outputPath('repeated-build');
  await cp(resolve('dist'), repeated, { recursive: true });
  expect((await buildOfflineWorker(repeated)).version).toBe(
    site.initialRelease,
  );
  expect(await digestTree(repeated)).toEqual(original);
});

test('another tab cannot interrupt a held native pointer after element blur or a new client', async ({
  page,
  context,
  site,
}) => {
  await start(page, site);
  const other = await otherClient(context, site);
  const first = page.getByRole('gridcell').nth(0);
  const second = page.getByRole('gridcell').nth(1);
  await first.focus();
  const bounds = (await second.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.down();
  // Safari may not focus buttons on mouse down; the slider also focuses its
  // button programmatically. This is a real element blur under a native hold.
  await second.focus();
  const input = await page.evaluate(() => (window as any).__f07Input);
  expect(
    input.some((event: any) => event.type === 'pointerdown' && event.trusted),
  ).toBe(true);
  expect(
    input.some((event: any) => event.type === 'blur' && !event.window),
  ).toBe(true);
  expect(input.filter((event: any) => event.type === 'pointerup')).toHaveLength(
    0,
  );
  const next = await site.release('held-pointer');
  await update(other);
  await waiting(page);
  await expect
    .poll(() => page.evaluate(() => (window as any).__f07Prepares))
    .toBeGreaterThan(0);
  const late = await otherClient(context, site);
  await page.waitForTimeout(1600);
  expect(await releaseName(page)).toBe(site.initialRelease);
  expect(await controllerRelease(page)).toBe(site.initialRelease);
  expect(await page.evaluate(() => caches.keys())).toContain(
    'cat-territory-release-' + site.initialRelease,
  );
  await page.mouse.up();
  await Promise.all([
    updated(page, next),
    updated(other, next),
    updated(late, next),
  ]);
  await claim(page);
  await expect(page.getByRole('gridcell').nth(1)).toHaveAttribute(
    'aria-label',
    /marked X/,
  );
});

test('composition blocks agreement until the input finishes', async ({
  page,
  context,
  site,
}) => {
  await start(page, site);
  const other = await otherClient(context, site);
  await page.evaluate(() =>
    window.dispatchEvent(
      new CompositionEvent('compositionstart', { data: 'cat' }),
    ),
  );
  const next = await site.release('composition');
  await update(other);
  await waiting(page);
  await expect
    .poll(() => page.evaluate(() => (window as any).__f07Prepares))
    .toBeGreaterThan(0);
  await page.waitForTimeout(1600);
  expect(await releaseName(page)).toBe(site.initialRelease);
  await page.evaluate(() =>
    window.dispatchEvent(
      new CompositionEvent('compositionend', { data: 'cat' }),
    ),
  );
  await Promise.all([updated(page, next), updated(other, next)]);
});

test('input after READY retains the old document and its unopened offline modules', async ({
  page,
  context,
  site,
  browserName,
}) => {
  await start(page, site);
  const other = await otherClient(context, site);
  await page.evaluate(() => {
    (window as any).__f07AfterReady = 'pointer';
  });
  const next = await site.release('late-input');
  await update(other);
  await updated(other, next);
  await expect.poll(() => controllerRelease(page)).toBe(next);
  expect(await releaseName(page)).toBe(site.initialRelease);
  expect(await page.evaluate(() => caches.keys())).toContain(
    'cat-territory-release-' + site.initialRelease,
  );
  await goOffline(context, site, browserName);
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.locator('.rules-modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await releaseLatePointer(page);
  await updated(page, next);
  await expect
    .poll(async () =>
      (await page.evaluate(() => caches.keys())).filter((key) =>
        key.startsWith('cat-territory-release-'),
      ),
    )
    .toEqual(['cat-territory-release-' + next]);
});

for (const refusal of ['session', 'backup'] as const) {
  test(`failed ${refusal} save vetoes READY and preserves the live owner`, async ({
    page,
    context,
    site,
  }) => {
    await start(page, site);
    const other = await otherClient(context, site);
    const cell = page.getByRole('gridcell').nth(0);
    await cell.click();
    await expect(cell).toHaveAttribute('aria-label', /marked X/);
    await expect
      .poll(() =>
        page.evaluate(() =>
          Object.keys(localStorage).some((key) =>
            key.startsWith('cat-territory-session-v3-'),
          ),
        ),
      )
      .toBe(true);
    await page.evaluate((refusal) => {
      if (refusal === 'backup') {
        const key = Object.keys(localStorage).find((key) =>
          key.startsWith('cat-territory-session-v3-'),
        )!;
        const saved = JSON.parse(localStorage.getItem(key)!);
        saved.puzzleIdentity = 'different archived puzzle';
        localStorage.setItem(key, JSON.stringify(saved));
      }
      (window as any).__f07Reject = refusal;
    }, refusal);
    const next = await site.release('save-' + refusal);
    await update(other);
    await waiting(page);
    await expect
      .poll(() => page.evaluate(() => (window as any).__f07SaveVetoes))
      .toBeGreaterThan(0);
    expect(await releaseName(page)).toBe(site.initialRelease);
    expect(await controllerRelease(page)).toBe(site.initialRelease);
    await expect(cell).toHaveAttribute('aria-label', /marked X/);
    await expect(other.getByRole('grid')).toHaveCount(0);
    await page.evaluate(() => {
      (window as any).__f07Reject = '';
      window.dispatchEvent(new Event('focus'));
    });
    await Promise.all([updated(page, next), updated(other, next)]);
    await claim(page);
    await expect(page.getByRole('gridcell').nth(0)).toHaveAttribute(
      'aria-label',
      /marked X/,
    );
    if (refusal === 'backup')
      expect(
        await page.evaluate(() =>
          Object.keys(localStorage).some((key) =>
            key.startsWith('cat-territory-session-recovery-v1-'),
          ),
        ),
      ).toBe(true);
  });
}

test('a save failure after READY vetoes reload after the controller changes', async ({
  page,
  context,
  site,
}) => {
  await start(page, site);
  const other = await otherClient(context, site);
  await page.getByRole('gridcell').nth(0).click();
  await page.evaluate(() => {
    (window as any).__f07AfterReady = 'save';
  });
  const next = await site.release('reload-veto');
  await update(other);
  await updated(other, next);
  await expect.poll(() => controllerRelease(page)).toBe(next);
  await expect
    .poll(() => page.evaluate(() => (window as any).__f07SaveVetoes))
    .toBeGreaterThan(0);
  expect(await releaseName(page)).toBe(site.initialRelease);
  expect(await page.evaluate(() => caches.keys())).toContain(
    'cat-territory-release-' + site.initialRelease,
  );
  await page.evaluate(() => {
    (window as any).__f07Reject = '';
    window.dispatchEvent(new Event('focus'));
  });
  await updated(page, next);
  await claim(page);
  await expect(page.getByRole('gridcell').nth(0)).toHaveAttribute(
    'aria-label',
    /marked X/,
  );
});

test('an unresponsive client never grants activation through a timeout', async ({
  page,
  context,
  site,
}) => {
  await start(page, site);
  const silent = await context.newPage();
  await silent.addInitScript(() => {
    navigator.serviceWorker.addEventListener(
      'message',
      (event) => {
        if (event.data?.type === 'PREPARE_UPDATE')
          event.stopImmediatePropagation();
      },
      true,
    );
  });
  await silent.goto(site.url);
  await ready(silent);
  const next = await site.release('silent-client');
  await update(page);
  await waiting(page);
  await page.waitForTimeout(6500);
  expect(await releaseName(page)).toBe(site.initialRelease);
  expect(await controllerRelease(page)).toBe(site.initialRelease);
  await silent.close();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await updated(page, next);
});

test('a document hidden after READY keeps its release until it resumes', async ({
  page,
  context,
  site,
}) => {
  await start(page, site);
  const other = await otherClient(context, site);
  await page.getByRole('gridcell').nth(0).click();
  await page.evaluate(() => {
    (window as any).__f07AfterReady = 'hidden';
  });
  const next = await site.release('hidden-after-ready');
  await update(other);
  await updated(other, next);
  await expect.poll(() => controllerRelease(page)).toBe(next);
  expect(await releaseName(page)).toBe(site.initialRelease);
  await expect(page.getByRole('grid')).toHaveCount(0);
  await expect(other.getByRole('gridcell').nth(0)).toHaveAttribute(
    'aria-label',
    /marked X/,
  );
  expect(await page.evaluate(() => caches.keys())).toContain(
    'cat-territory-release-' + site.initialRelease,
  );
  // Simulate lifecycle delivery deterministically, not device backgrounding.
  await page.evaluate(() => {
    delete (document as any).visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await updated(page, next);
  await claim(page);
  await expect(page.getByRole('gridcell').nth(0)).toHaveAttribute(
    'aria-label',
    /marked X/,
  );
});

test('ownership can transfer during agreement without an old owner overwriting progress', async ({
  page,
  context,
  site,
}) => {
  await start(page, site);
  const other = await otherClient(context, site);
  await page.getByRole('gridcell').nth(0).click();
  const held = (await page.getByRole('gridcell').nth(1).boundingBox())!;
  await page.mouse.move(held.x + held.width / 2, held.y + held.height / 2);
  await page.mouse.down();
  const next = await site.release('ownership-transfer');
  await update(other);
  await waiting(page);
  await expect
    .poll(() => page.evaluate(() => (window as any).__f07Prepares))
    .toBeGreaterThan(0);
  await claim(other);
  await expect(page.getByRole('grid')).toHaveCount(0);
  await expect(other.getByRole('gridcell').nth(0)).toHaveAttribute(
    'aria-label',
    /marked X/,
  );
  await other.getByRole('gridcell').nth(2).press('Space');
  await expect(other.getByRole('gridcell').nth(2)).toHaveAttribute(
    'aria-label',
    /marked X/,
  );
  await page.mouse.up();
  await Promise.all([updated(page, next), updated(other, next)]);
  await claim(page);
  for (const index of [0, 2])
    await expect(page.getByRole('gridcell').nth(index)).toHaveAttribute(
      'aria-label',
      /marked X/,
    );
  await expect(page.getByRole('gridcell').nth(1)).not.toHaveAttribute(
    'aria-label',
    /marked X/,
  );
});

test('legacy ACTIVATE_UPDATE stays waiting until every legacy window closes', async ({
  page,
  context,
  site,
}) => {
  await site.legacy();
  await page.goto(site.url);
  await ready(page);
  const other = await context.newPage();
  await other.goto(site.url);
  await ready(other);
  const next = await site.release('from-legacy', false, true);
  await update(page);
  await waiting(page);
  await page.evaluate(async () => {
    const worker = (await navigator.serviceWorker.getRegistration())!.waiting!;
    worker.postMessage({ type: 'ACTIVATE_UPDATE' });
    // Even a modern caller cannot bypass the legacy active worker's capability check.
    worker.postMessage({ type: 'ACTIVATE_UPDATE', protocol: 2 });
  });
  await page.waitForTimeout(5500);
  await expect(
    page.getByRole('heading', { name: 'Legacy release' }),
  ).toBeVisible();
  expect(site.activated(next)).toBe(false);
  await page.close();
  expect(site.activated(next)).toBe(false);
  await other.close();
  await expect.poll(() => site.activated(next), { timeout: 10_000 }).toBe(true);
  const current = await context.newPage();
  await current.goto(site.url);
  await ready(current);
  await updated(current, next);
  await expect(current.getByRole('grid')).toBeVisible();
  expect(
    await current.evaluate(() => localStorage.getItem('f07-legacy-marker')),
  ).toBe('retained');
});

test('rollback activation and cleanup serialize around a retained release cache', async ({
  page,
  context,
  site,
}) => {
  await start(page, site);
  const other = await otherClient(context, site);
  await page.evaluate(() => {
    (window as any).__f07AfterReady = 'pointer';
  });
  const next = await site.release('before-rollback');
  await update(other);
  await updated(other, next);
  expect(await releaseName(page)).toBe(site.initialRelease);
  expect(await controllerRelease(page)).toBe(next);
  const rollback = site.restoreInitial();
  await update(other);
  await waiting(other);
  await other.evaluate(
    () =>
      new Promise<void>((acquired) => {
        void navigator.locks.request(
          'cat-territory-release-cache-v2',
          async () => {
            acquired();
            await new Promise<void>((release) => {
              (window as any).__f07ReleaseCacheLock = release;
            });
          },
        );
      }),
  );
  await releaseLatePointer(page);
  await updated(page, next);
  await other.evaluate(() =>
    navigator.serviceWorker.controller!.postMessage({
      type: 'CLIENT_RELEASE',
      protocol: 2,
    }),
  );
  // The bounded agreement finishes while the explicit competing cache operation holds the lock.
  await other.waitForTimeout(5500);
  expect(await controllerRelease(other)).toBe(next);
  expect(await other.evaluate(() => caches.keys())).toContain(
    'cat-territory-release-' + rollback,
  );
  await other.evaluate(() => (window as any).__f07ReleaseCacheLock());
  await Promise.all([updated(page, rollback), updated(other, rollback)]);
  await expect
    .poll(async () =>
      (await other.evaluate(() => caches.keys())).filter((key) =>
        key.startsWith('cat-territory-release-'),
      ),
    )
    .toEqual(['cat-territory-release-' + rollback]);
});
