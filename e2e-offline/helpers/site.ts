import {
  test as base,
  expect,
  type Page,
  type BrowserContext,
} from '@playwright/test';
import { createServer } from 'node:http';
import {
  cp,
  readFile,
  readdir,
  writeFile,
  rename,
  mkdir,
} from 'node:fs/promises';
import { resolve, extname, join } from 'node:path';
import { buildOfflineWorker } from '../../scripts/build-offline-worker.mjs';

export type Site = {
  url: string;
  initialRelease: string;
  disconnect: () => void;
  release: (
    name: string,
    failAsset?: boolean,
    notifyActivation?: boolean,
  ) => Promise<string>;
  releaseWithHeaders: (name: string, headers: string) => Promise<string>;
  restoreInitial: () => string;
  legacy: () => Promise<void>;
  activated: (release: string) => boolean;
};

export const test = base.extend<{ site: Site }>({
  page: async ({ page }, use) => {
    await page.addInitScript(() =>
      localStorage.setItem('cat-territory-gesture-coach-v3', 'done'),
    );
    await use(page);
  },
  site: async ({}, use, testInfo) => {
    const root = testInfo.outputPath('releases');
    let active = join(root, 'initial'),
      blocked: string | null = null;
    const activationSignals = new Set<string>();
    async function release(
      name: string,
      failAsset = false,
      notifyActivation = false,
    ) {
      const dir = join(root, name);
      await cp(resolve('dist'), dir, { recursive: true });
      if (name !== 'initial') {
        const files = (await readdir(join(dir, 'assets'))).filter(
          (x) => x.endsWith('.js') || x.endsWith('.css'),
        );
        const names = files.map((file) => [
          file,
          file.replace(/\.(js|css)$/, `-${name}.$1`),
        ]);
        for (const path of [
          'index.html',
          ...files.map((file) => 'assets/' + file),
        ]) {
          let content = await readFile(join(dir, path), 'utf8');
          for (const [before, after] of names)
            content = content.replaceAll(before, after);
          await writeFile(join(dir, path), content);
        }
        for (const [before, after] of names)
          await rename(join(dir, 'assets', before), join(dir, 'assets', after));
      }
      if (name === 'initial') {
        // The tested initial artifact is byte-identical to dist.
        const html = await readFile(join(dir, 'index.html'), 'utf8');
        const version = html.match(
          /<meta name="cat-territory-release" content="([a-f0-9]{20})">/,
        )?.[1];
        if (!version) throw new Error('Built release marker is missing');
        blocked = null;
        active = dir;
        return version;
      }
      const manifest = await buildOfflineWorker(dir);
      if (notifyActivation) {
        // Only the explicit legacy compatibility fixture adds this observer.
        const worker = await readFile(join(dir, 'sw.js'), 'utf8');
        await writeFile(
          join(dir, 'sw.js'),
          worker +
            `\nself.addEventListener('activate', (event) => event.waitUntil(fetch(new URL('./__test_activation__?release=${manifest.version}', self.registration.scope))));\n`,
        );
      }
      blocked = failAsset
        ? '/' + manifest.paths.find((p: string) => p.endsWith('.js'))
        : null;
      active = dir;
      return manifest.version;
    }
    const initialRelease = await release('initial');
    let disconnected = false;
    const server = createServer(async (req, res) => {
      if (disconnected) {
        req.socket.destroy();
        return;
      }
      try {
        const requested = new URL(req.url!, 'http://localhost');
        const pathname = requested.pathname;
        if (pathname === '/__test_activation__') {
          activationSignals.add(requested.searchParams.get('release') ?? '');
          res.writeHead(204);
          res.end();
          return;
        }
        if (pathname === '/index.html') {
          res.writeHead(307, { Location: '/' });
          res.end();
          return;
        }
        if (pathname === blocked) {
          res.writeHead(503);
          res.end();
          return;
        }
        const file = resolve(
          active,
          '.' + (pathname === '/' ? '/index.html' : pathname),
        );
        if (!file.startsWith(active + '/')) throw Error('Invalid path');
        const bytes = await readFile(file);
        // Apply hosting headers. This loopback HTTP fixture omits only the
        // HTTPS transport directive; the built artifact stays byte-identical.
        const headers = await readFile(join(active, '_headers'), 'utf8').catch(
          () => '',
        );
        let wildcard = false;
        for (const line of headers.split('\n')) {
          if (/^\S/.test(line)) wildcard = line.trim() === '/*';
          else if (wildcard && line.includes(':')) {
            const colon = line.indexOf(':');
            const name = line.slice(0, colon).trim();
            const value = line.slice(colon + 1).trim();
            res.setHeader(
              name,
              name.toLowerCase() === 'content-security-policy'
                ? value.replace(/;\s*upgrade-insecure-requests\b/g, '')
                : value,
            );
          }
        }
        res.setHeader(
          'Content-Type',
          extname(file) === '.js'
            ? 'text/javascript'
            : extname(file) === '.css'
              ? 'text/css'
              : extname(file) === '.html'
                ? 'text/html'
                : extname(file) === '.svg'
                  ? 'image/svg+xml'
                  : extname(file) === '.png'
                    ? 'image/png'
                    : extname(file) === '.webmanifest'
                      ? 'application/manifest+json'
                      : 'application/octet-stream',
        );
        res.setHeader('Cache-Control', 'no-store');
        res.end(bytes);
      } catch {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const address = server.address() as { port: number };
    try {
      await use({
        url: `http://127.0.0.1:${address.port}`,
        release,
        async releaseWithHeaders(name, headers) {
          const dir = join(root, name);
          await cp(resolve('dist'), dir, { recursive: true });
          await writeFile(join(dir, '_headers'), headers);
          const result = await buildOfflineWorker(dir);
          blocked = null;
          active = dir;
          return result.version;
        },
        initialRelease,
        activated: (version) => activationSignals.has(version),
        restoreInitial() {
          active = join(root, 'initial');
          blocked = null;
          return initialRelease;
        },
        async legacy() {
          const dir = join(root, 'legacy');
          await mkdir(join(dir, 'assets'), { recursive: true });
          const worker = await readFile(
            new URL('../fixtures/legacy-service-worker.js', import.meta.url),
            'utf8',
          );
          await writeFile(
            join(dir, 'sw.js'),
            worker
              .replace('__RELEASE_VERSION__', 'legacy-fixture')
              .replace(
                '/* __PRECACHE__ */ []',
                JSON.stringify(['./index.html', './assets/legacy-lazy.js']),
              ),
          );
          await writeFile(
            join(dir, 'assets/legacy-lazy.js'),
            'export const legacy = true;',
          );
          await writeFile(
            join(dir, 'index.html'),
            `<!doctype html><html><head><meta charset="utf-8"></head><body>
            <h1>Legacy release</h1>
            <script>
              localStorage.setItem('f07-legacy-marker', 'retained');
              navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((registration) => {
                registration.addEventListener('updatefound', () => {
                  const worker = registration.installing;
                  worker.addEventListener('statechange', () => {
                    if (worker.state === 'installed' && registration.waiting)
                      registration.waiting.postMessage({ type: 'ACTIVATE_UPDATE' });
                  });
                });
              });
            </script>
          </body></html>`,
          );
          active = dir;
          blocked = null;
        },
        disconnect() {
          disconnected = true;
          server.closeAllConnections();
        },
      });
    } finally {
      await new Promise<void>((r) => {
        server.close(() => r());
        server.closeAllConnections();
      });
    }
  },
});

export async function ready(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((r) =>
        navigator.serviceWorker.addEventListener(
          'controllerchange',
          () => r(),
          {
            once: true,
          },
        ),
      );
  });
}

export async function releaseName(page: Page) {
  return page
    .locator('meta[name="cat-territory-release"]')
    .getAttribute('content');
}

export async function goOffline(
  context: BrowserContext,
  site: Site,
  browserName: string,
) {
  if (browserName === 'webkit') {
    site.disconnect();
    await expect(
      fetch(site.url, { signal: AbortSignal.timeout(5000) }),
    ).rejects.toThrow();
  } else {
    await context.setOffline(true);
  }
}

export { expect };
