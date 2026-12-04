import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

// Called after Vite has written HTML, lazy chunks and the generation worker.
export async function buildOfflineWorker(outDir) {
  const template = await readFile(
    new URL('../src/serviceWorker.js', import.meta.url),
    'utf8',
  );
  const paths = [];
  async function visit(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.name !== 'sw.js' && !entry.name.endsWith('.map'))
        paths.push(relative(outDir, path).split('\\').join('/'));
    }
  }
  await visit(outDir);
  paths.sort();
  const htmlPath = join(outDir, 'index.html');
  const originalHtml = await readFile(htmlPath, 'utf8');
  const meta =
    '<meta name="cat-territory-release" content="__RELEASE_VERSION__">';
  const metaPattern = /<meta name="cat-territory-release" content="[^"]*">/;
  // The document identifies its own release after a newer worker claims it.
  // Normalize the marker before hashing so repeated builds are idempotent.
  const html = metaPattern.test(originalHtml)
    ? originalHtml.replace(metaPattern, meta)
    : originalHtml.replace('</head>', `${meta}\n</head>`);
  const hash = createHash('sha256');
  const hashRecord = (path, content) => {
    const bytes = Buffer.from(content);
    hash
      .update(path)
      .update('\0')
      .update(String(bytes.length))
      .update('\0')
      .update(bytes)
      .update('\0');
  };
  hashRecord('service-worker-template', template);
  for (const path of paths)
    hashRecord(
      path,
      path === 'index.html' ? html : await readFile(join(outDir, path)),
    );
  // Hosting controls affect cached responses, but are not public resources.
  const controls = new Set(['_headers', '_redirects', '_routes.json']);
  const publicPaths = paths.filter((path) => !controls.has(path));
  const precache = new Set(publicPaths.map((path) => './' + path));
  const manifest = JSON.parse(
    await readFile(join(outDir, 'manifest.webmanifest'), 'utf8'),
  );
  const base = 'https://offline.invalid/';
  for (const icon of manifest.icons ?? []) {
    const url = new URL(icon.src, base);
    if (url.origin !== new URL(base).origin) continue;
    const file = decodeURIComponent(url.pathname.slice(1));
    if (!publicPaths.includes(file))
      throw new Error(`Manifest icon is missing from the build: ${icon.src}`);
    // A query-bearing icon is a separate cache key. Do not ignore all queries.
    precache.add('./' + url.pathname.slice(1) + url.search);
  }
  const urls = [...precache].sort();
  // Cache URL changes also create a release when physical bytes stay the same.
  hashRecord('precache-urls', JSON.stringify(urls));
  const version = hash.digest('hex').slice(0, 20);
  const worker = template
    .replace('__RELEASE_VERSION__', version)
    .replace('/* __PRECACHE__ */ []', JSON.stringify(urls));
  await writeFile(join(outDir, 'sw.js'), worker);
  await writeFile(
    htmlPath,
    html.replace(meta, meta.replace('__RELEASE_VERSION__', version)),
  );
  return { version, paths: publicPaths };
}
