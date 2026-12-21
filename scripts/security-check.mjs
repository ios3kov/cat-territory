import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [headers, serviceWorker] = await Promise.all([
  readFile(resolve('dist/_headers'), 'utf8'),
  readFile(resolve('dist/sw.js'), 'utf8'),
]);
const requiredHeaders = [
  'X-Frame-Options: DENY',
  'X-Content-Type-Options: nosniff',
  'Referrer-Policy: no-referrer',
  'Permissions-Policy:',
  'camera=()',
  'microphone=()',
  'geolocation=()',
  'payment=()',
  'Content-Security-Policy:',
];
const requiredCsp = [
  "default-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "connect-src 'self'",
  "worker-src 'self'",
  'upgrade-insecure-requests',
];

const policies = new Set(
  headers
    .match(/^  Content-Security-Policy: (.+)$/m)?.[1]
    .split(';')
    .map((value) => value.trim()),
);
const missing = [
  ...requiredHeaders.filter((value) => !headers.includes(value)),
  ...requiredCsp.filter((value) => !policies.has(value)),
];
if (missing.length)
  throw new Error(`Security policy is missing: ${missing.join(', ')}`);

const cacheList = serviceWorker.match(/^const FILES = (\[.*\]);$/m)?.[1];
const paths = JSON.parse(cacheList ?? 'null');
if (!Array.isArray(paths) || !paths.includes('./index.html'))
  throw new Error('Missing offline manifest or game entry');
const allowed =
  /^\.\/(?:assets\/[\w.-]+\.(?:avif|css|js|png|svg|webp|woff2)|assets\/audio-warmup-[\w-]+\.wav|index\.html|manifest\.webmanifest|attic-fonts\.txt|nap-(?:48|180|192|512|maskable-512)\.png|nap-180\.png\?v=3)$/;
for (const path of paths)
  if (typeof path !== 'string' || !allowed.test(path))
    throw new Error('Unexpected file in the offline game manifest');
console.log(
  `Production security headers and offline asset boundary: OK (${paths.length} entries)`,
);
