import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test, expect, ready, goOffline } from './helpers/site';

test('every exact manifest icon URL loads offline without warming the HTTP cache', async ({
  page,
  context,
  browserName,
  site,
}) => {
  const manifest = JSON.parse(
    await readFile(resolve('dist/manifest.webmanifest'), 'utf8'),
  );
  const icons: string[] = manifest.icons.map(
    (icon: { src: string }) => icon.src,
  );
  expect(icons).toContain('./icon-180.png?v=2');
  await page.goto(site.url);
  await expect(page.getByRole('grid')).toBeVisible();
  await ready(page);
  const cached = await page.evaluate(async (version) => {
    const cache = await caches.open('cat-territory-release-' + version);
    return (await cache.keys()).map((request) => request.url);
  }, site.initialRelease);
  for (const icon of icons)
    expect(cached).toContain(new URL(icon, site.url).href);
  if (browserName === 'chromium') {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.clearBrowserCache');
    await cdp.detach();
  }
  // The fixture sends no-store. WebKit additionally loses its entire network
  // connection; no icon is manually requested before this offline navigation.
  await goOffline(context, site, browserName);
  await page.reload();
  await expect(page.getByRole('grid')).toBeVisible();
  const images = await page.evaluate(async (icons) => {
    return Promise.all(
      icons.map(
        (src) =>
          new Promise<{ src: string; width: number; height: number }>(
            (resolve, reject) => {
              const image = new Image();
              image.onload = () =>
                resolve({
                  src,
                  width: image.naturalWidth,
                  height: image.naturalHeight,
                });
              image.onerror = () =>
                reject(new Error('Offline icon failed: ' + src));
              image.src = src;
            },
          ),
      ),
    );
  }, icons);
  expect(images.find((image) => image.src === './icon-180.png?v=2')).toEqual({
    src: './icon-180.png?v=2',
    width: 180,
    height: 180,
  });
  for (const image of images) {
    expect(image.width).toBeGreaterThan(0);
    expect(image.height).toBeGreaterThan(0);
  }
  expect(
    await page.evaluate(async () => {
      try {
        await fetch('./icon-180.png?v=unlisted');
        return true;
      } catch {
        return false;
      }
    }),
  ).toBe(false);
});
