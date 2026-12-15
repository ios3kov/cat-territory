import { expect, test } from '@playwright/test';
import { REGION_COLORS } from '../src/game';
import { levelData } from './helpers/generatedLevel';

const levelOne = levelData(0);

function lab(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const f = (v: number) =>
    v > (6 / 29) ** 3 ? Math.cbrt(v) : v / (3 * (6 / 29) ** 2) + 4 / 29;
  const x = f((r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047),
    y = f(r * 0.2126729 + g * 0.7151522 + b * 0.072175),
    z = f((r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

test('palette has stronger chroma and more separation without duplicate colors', () => {
  const old = [
    '#efabb2',
    '#f1cd72',
    '#92cf9f',
    '#8fc3e2',
    '#b99bd8',
    '#e9a3cc',
    '#9bcfcb',
    '#efb78f',
    '#a9b9eb',
    '#c3d789',
  ].map(lab);
  const current = REGION_COLORS.map(lab);
  expect(new Set(REGION_COLORS).size).toBe(10);
  for (let i = 0; i < current.length; i++)
    expect(Math.hypot(current[i][1], current[i][2])).toBeGreaterThan(
      Math.hypot(old[i][1], old[i][2]),
    );
  const minimum = (colors: number[][]) =>
    Math.min(
      ...colors.flatMap((a, i) =>
        colors
          .slice(i + 1)
          .map((b) => Math.hypot(...a.map((v, j) => v - b[j]))),
      ),
    );
  expect(minimum(current)).toBeGreaterThan(minimum(old) * 1.2);
});

test('idle cats have distinct motion and restore after a hidden tab suspends', async ({
  page,
}, testInfo) => {
  await page.addInitScript(
    ({ level, cacheKey }) => {
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
      localStorage.setItem(cacheKey, JSON.stringify(level));
    },
    { level: levelOne.level, cacheKey: levelOne.cacheKey },
  );
  await page.goto('/');
  for (const i of levelOne.solutionCells.slice(0, 3)) {
    await page.locator(`[data-cell-index="${i}"]`).click({ button: 'right' });
    await page.waitForTimeout(450);
  }
  const bodies = page.locator('.live-cat .cat-idle-body');
  const motion = await bodies.evaluateAll((elements) =>
    elements.map((el) => {
      const animation = el.getAnimations()[0];
      animation.pause();
      animation.currentTime = 0;
      const initial = getComputedStyle(el).transform;
      animation.currentTime =
        Number(animation.effect!.getTiming().duration) * 0.6;
      return {
        name: getComputedStyle(el).animationName,
        changed: getComputedStyle(el).transform !== initial,
      };
    }),
  );
  expect(new Set(motion.map((m) => m.name)).size).toBe(3);
  expect(motion.every((m) => m.changed)).toBe(true);
  const portraits = page.locator('.live-cat .cat-head-turn');
  await expect(portraits).toHaveCount(3);
  await expect(portraits.locator('.cat-lid')).toHaveCount(6);
  const poses = await portraits.evaluateAll((heads) => {
    function at(node: Element, t: number) {
      const animation = node.getAnimations()[0];
      const { duration, delay } = animation.effect!.getTiming();
      animation.pause();
      // Sample one complete period past zero, independent of the cat's phase.
      animation.currentTime = delay! + Number(duration) * (1 + t);
      const style = getComputedStyle(node);
      return { transform: style.transform, clip: style.clipPath };
    }
    return heads.map((head) => {
      const muzzle = head.querySelector('.cat-muzzle')!;
      const blinks = [...muzzle.querySelectorAll('.cat-lid')].every((lid) => {
        const peeking = lid.classList.contains('cat-peek');
        const open = at(lid, 0);
        const shut = at(lid, peeking ? 0.18 : 0.6);
        return peeking
          ? open.transform !== shut.transform
          : open.clip !== shut.clip;
      });
      // Perspective and body rotation move the bounding box edges unevenly.
      // Track the muzzle centre against the width of a front-facing head.
      const centerX = () => {
        const { x, width } = muzzle.getBoundingClientRect();
        return x + width / 2;
      };
      at(head, 0);
      const neutral = head.getBoundingClientRect();
      const left = at(head, 0.18);
      const lookLeft = at(muzzle, 0.18);
      const x = centerX();
      const right = at(head, 0.66);
      const lookRight = at(muzzle, 0.66);
      return {
        duration: getComputedStyle(head).animationDuration,
        turns: left.transform !== right.transform,
        shifts: lookLeft.transform !== lookRight.transform,
        travel: (centerX() - x) / neutral.width,
        blinks,
      };
    });
  });
  expect(new Set(poses.map((p) => p.duration)).size).toBe(3);
  for (const pose of poses) {
    expect(pose).toMatchObject({ turns: true, shifts: true, blinks: true });
    expect(pose.travel).toBeGreaterThan(0.05);
  }
  await page.screenshot({ path: testInfo.outputPath('cats-and-colors.png') });
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('grid')).toHaveCount(0);
  await expect(bodies).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(bodies).toHaveCount(3);
  for (const body of await bodies.all())
    await expect(body).toHaveCSS('animation-play-state', 'running');
  const layers = page.locator('.cat-head-turn, .cat-muzzle, .cat-lid');
  const states = () =>
    layers.evaluateAll((nodes) => [
      ...new Set(nodes.map((n) => getComputedStyle(n).animationPlayState)),
    ]);
  await expect(layers).toHaveCount(12);
  expect(await states()).toEqual(['running']);
  const cells = page.locator('.cell:has(.live-cat)');
  await cells.evaluateAll((nodes) =>
    nodes.forEach((n) => n.setAttribute('data-turn', 'moving')),
  );
  expect(await states()).toEqual(['paused']);
  await cells.evaluateAll((nodes) =>
    nodes.forEach((n) => n.removeAttribute('data-turn')),
  );
  expect(await states()).toEqual(['running']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(bodies).toHaveCount(3);
  for (const body of await bodies.all())
    await expect(body).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.cat-muzzle:visible')).toHaveCount(0);
  await expect(portraits.first()).toHaveCSS('animation-name', 'none');
});

test('winning cat animates in the result and respects reduced motion', async ({
  page,
}, testInfo) => {
  await page.addInitScript(
    ({ level, cacheKey }) => {
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done');
      localStorage.setItem(cacheKey, JSON.stringify(level));
    },
    { level: levelOne.level, cacheKey: levelOne.cacheKey },
  );
  await page.goto('/');
  for (const i of levelOne.solutionCells) {
    await page.locator(`[data-cell-index="${i}"]`).click({ button: 'right' });
    await page.waitForTimeout(450);
  }
  const body = page.locator('.board .celebrating-cat .cat-idle-body').first();
  await expect(page.locator('.celebrating-cat .cat-muzzle')).toHaveCount(0);
  await expect(body).toHaveCSS('animation-name', 'cat-victory');
  const changed = await body.evaluate((el) => {
    const a = el.getAnimations()[0];
    a.pause();
    a.currentTime = 0;
    const initial = getComputedStyle(el).transform;
    a.currentTime = 528;
    return getComputedStyle(el).transform !== initial;
  });
  expect(changed).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('winning-cat.png') });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(body).toHaveCSS('animation-name', 'none');
});
