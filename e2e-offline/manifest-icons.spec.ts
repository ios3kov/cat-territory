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
  const variants = [
    { src: './nap-180.png?v=3', size: 180, purpose: 'any' },
    { src: './nap-192.png', size: 192, purpose: 'any' },
    { src: './nap-512.png', size: 512, purpose: 'any' },
    { src: './nap-maskable-512.png', size: 512, purpose: 'maskable' },
  ];
  expect(manifest).toMatchObject({
    name: 'Where Cats Nap',
    short_name: 'Where Cats Nap',
    start_url: './',
    scope: './',
    display: 'standalone',
    icons: variants.map(({ src, size, purpose }) => ({
      src,
      purpose,
      type: 'image/png',
      sizes: `${size}x${size}`,
    })),
  });
  await page.goto(site.url);
  await expect(page).toHaveTitle(manifest.name);
  await expect(
    page.locator('meta[name="apple-mobile-web-app-title"]'),
  ).toHaveAttribute('content', manifest.name);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    './manifest.webmanifest',
  );
  const touch = page.locator('link[rel="apple-touch-icon"]');
  await expect(touch).toHaveAttribute('href', variants[0].src);
  await expect(touch).toHaveAttribute('sizes', '180x180');
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
    'href',
    './nap-48.png',
  );
  const expected = [...variants, { src: './nap-48.png', size: 48 }];
  const icons = expected.map(({ src }) => src);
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
  expect(images).toEqual(
    expected.map(({ src, size }) => ({ src, width: size, height: size })),
  );
  expect(
    await page.evaluate(async () => {
      try {
        await fetch('./nap-180.png?v=unlisted');
        return true;
      } catch {
        return false;
      }
    }),
  ).toBe(false);
});
