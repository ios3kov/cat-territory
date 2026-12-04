import { cp, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { buildOfflineWorker } from '../scripts/build-offline-worker.mjs';
import { test, expect, ready, releaseName, goOffline } from './helpers/site';

for (const control of ['_headers', '_redirects', '_routes.json']) {
  test(`${control} changes the release without becoming a precached resource`, async ({}, testInfo) => {
    const dir = testInfo.outputPath('metadata-release');
    await cp(resolve('dist'), dir, { recursive: true });
    const initial = await buildOfflineWorker(dir);
    const content = await readFile(join(dir, control), 'utf8').catch(() => '');
    await writeFile(join(dir, control), content + '\n');
    const changed = await buildOfflineWorker(dir);
    expect(changed.version).not.toBe(initial.version);
    expect(changed.paths).not.toContain(control);
    expect(await readFile(join(dir, 'sw.js'), 'utf8')).not.toContain(
      `"./${control}"`,
    );
    const worker = await readFile(join(dir, 'sw.js'), 'utf8');
    const html = await readFile(join(dir, 'index.html'), 'utf8');
    expect(await buildOfflineWorker(dir)).toEqual(changed);
    expect(await readFile(join(dir, 'sw.js'), 'utf8')).toBe(worker);
    expect(await readFile(join(dir, 'index.html'), 'utf8')).toBe(html);
  });
}

test('a headers-only update replaces the policy on an offline navigation response', async ({
  page,
  context,
  browserName,
  site,
}) => {
  const oldHeaders = await readFile(resolve('dist/_headers'), 'utf8');
  expect(oldHeaders).toContain("media-src 'self'");
  const policy = (headers: string) =>
    headers
      .match(/Content-Security-Policy: (.+)/)![1]
      .replace('; upgrade-insecure-requests', '');
  const first = await page.goto(site.url);
  expect(first!.headers()['content-security-policy']).toBe(policy(oldHeaders));
  await expect(page.getByRole('grid')).toBeVisible();
  await ready(page);
  const before = await page.reload();
  expect(before!.fromServiceWorker()).toBe(true);
  expect(before!.headers()['content-security-policy']).toBe(policy(oldHeaders));
  const newHeaders = oldHeaders.replace("media-src 'self'", "media-src 'none'");
  const next = await site.releaseWithHeaders('headers-only', newHeaders);
  expect(next).not.toBe(site.initialRelease);
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())!.update();
  });
  await expect.poll(() => releaseName(page), { timeout: 20_000 }).toBe(next);
  await goOffline(context, site, browserName);
  const after = await page.reload();
  expect(after!.fromServiceWorker()).toBe(true);
  expect(after!.headers()['content-security-policy']).toBe(policy(newHeaders));
  expect(await releaseName(page)).toBe(next);
  await expect(page.getByRole('grid')).toBeVisible();
});
