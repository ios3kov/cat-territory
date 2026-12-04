import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';
import {
  REQUIRED_JOBS,
  createBuild,
  gateEvidence,
  sealGate,
  stageBuild,
  verifyBuild,
  verifyRelease,
} from './release-artifact.mjs';

const exec = promisify(execFile);
const source = {
  repository: 'example/cats',
  sha: 'a'.repeat(40),
  runId: '42',
  attempt: 1,
};
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'cat-release-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dist = join(root, 'built-dist');
  const artifact = join(root, 'artifact');
  await mkdir(join(dist, 'assets'), { recursive: true });
  await mkdir(join(dist, '.well-known'));
  const files = {
    'index.html': '<html><script src="/assets/app.js"></script></html>',
    'assets/app.js': 'console.log("verified build");',
    'sw.js': 'const cache = "v1";',
    _headers: '/*\n  X-Content-Type-Options: nosniff\n',
    'manifest.webmanifest': '{"name":"Cat Territory"}',
    '.well-known/example.json': '{}',
  };
  for (const [path, bytes] of Object.entries(files))
    await writeFile(join(dist, path), bytes);
  const { manifestDigest } = await createBuild(dist, artifact, source);
  const expected = { ...source, buildAttempt: source.attempt, manifestDigest };
  return { root, dist, artifact, expected, manifestDigest };
}

function successfulNeeds(manifestDigest) {
  const needs = Object.fromEntries(
    REQUIRED_JOBS.map((name) => [name, { result: 'success' }]),
  );
  needs.static.outputs = {
    'artifact-id': '123',
    'artifact-digest': 'b'.repeat(64),
    sha: source.sha,
    'build-attempt': '1',
    'manifest-digest': manifestDigest,
  };
  for (const name of ['offline', 'performance'])
    needs[name].outputs = {
      'tested-artifact-id': '123',
      'tested-sha': source.sha,
    };
  return needs;
}

test('stages the exact build, including headers and hidden assets', async (t) => {
  const { root, artifact, expected } = await fixture(t);
  const target = join(root, 'tested-dist');
  await stageBuild(artifact, target, expected);
  const { manifest } = await verifyBuild(artifact, expected, target);
  assert.equal(manifest.files.length, 6);
  assert.ok(manifest.files.some((file) => file.path === '_headers'));
  assert.ok(
    manifest.files.some((file) => file.path === '.well-known/example.json'),
  );
  await assert.rejects(stageBuild(artifact, target, expected), /must be empty/);
});

test('detects mutations in the tested root dist, even when downloaded bytes remain intact', async (t) => {
  const { root, artifact, expected } = await fixture(t);
  const target = join(root, 'tested-dist');
  await stageBuild(artifact, target, expected);
  await writeFile(join(target, 'assets/app.js'), 'unverified replacement');
  await verifyBuild(artifact, expected);
  await assert.rejects(verifyBuild(artifact, expected, target), /files differ/);
});

for (const [name, mutate] of [
  [
    'changed service worker',
    (path) => writeFile(join(path, 'sw.js'), 'changed'),
  ],
  ['missing headers', (path) => rm(join(path, '_headers'))],
  ['extra asset', (path) => writeFile(join(path, 'unverified.js'), 'extra')],
  ['symlink asset', (path) => symlink('index.html', join(path, 'alias.html'))],
])
  test(`rejects ${name}`, async (t) => {
    const { artifact, expected } = await fixture(t);
    await mutate(join(artifact, 'dist'));
    await assert.rejects(
      verifyBuild(artifact, expected),
      /files differ|regular files/,
    );
  });

test('rejects scripts outside dist and symlinked wrapper roots', async (t) => {
  const { root, artifact, expected } = await fixture(t);
  await writeFile(
    join(artifact, 'install.mjs'),
    'throw new Error("must not execute")',
  );
  await assert.rejects(verifyBuild(artifact, expected), /Unexpected files/);
  await rm(join(artifact, 'install.mjs'));
  await symlink(artifact, join(root, 'alias'));
  await assert.rejects(
    verifyBuild(join(root, 'alias'), expected),
    /Expected a directory/,
  );
});

for (const [field, value] of [
  ['repository', 'another/repo'],
  ['sha', 'c'.repeat(40)],
  ['runId', '99'],
  ['buildAttempt', 2],
])
  test(`rejects another build ${field}`, async (t) => {
    const { artifact, expected } = await fixture(t);
    await assert.rejects(
      verifyBuild(artifact, { ...expected, [field]: value }),
      /does not match/,
    );
  });

for (const [name, mutate] of [
  [
    'path traversal',
    (manifest) => {
      manifest.files[0].path = '../outside';
    },
  ],
  [
    'absolute path',
    (manifest) => {
      manifest.files[0].path = '/outside';
    },
  ],
  [
    'Windows path',
    (manifest) => {
      manifest.files[0].path = 'C:\\outside';
    },
  ],
  [
    'duplicate path',
    (manifest) => {
      manifest.files.push(manifest.files[0]);
    },
  ],
  [
    'invalid hash',
    (manifest) => {
      manifest.files[0].sha256 = 'not-a-hash';
    },
  ],
])
  test(`rejects manifest ${name}`, async (t) => {
    const { artifact, expected } = await fixture(t);
    const path = join(artifact, 'build-manifest.json');
    const manifest = JSON.parse(await readFile(path, 'utf8'));
    mutate(manifest);
    await writeFile(path, JSON.stringify(manifest));
    await assert.rejects(
      verifyBuild(artifact, { ...expected, manifestDigest: undefined }),
      /Invalid|Duplicate/,
    );
  });

test('binds the original manifest bytes, not only its decoded file list', async (t) => {
  const { artifact, expected } = await fixture(t);
  const path = join(artifact, 'build-manifest.json');
  await writeFile(path, (await readFile(path, 'utf8')) + '\n');
  await assert.rejects(
    verifyBuild(artifact, expected),
    /manifest digest mismatch/,
  );
});

test('safe partial rerun accepts the same tested build with a newer gate attempt', async (t) => {
  const { artifact, manifestDigest } = await fixture(t);
  const gateSource = { ...source, attempt: 2 };
  const gate = await sealGate(
    artifact,
    successfulNeeds(manifestDigest),
    gateSource,
  );
  assert.equal(gate.build.buildAttempt, 1);
  assert.equal(gate.gateAttempt, 2);
  await verifyRelease(artifact, gateSource);
  await assert.rejects(verifyRelease(artifact, source), /Gate attempt/);
});

test('a separately rebuilt static job cannot reuse old consumer results', () => {
  const needs = successfulNeeds('d'.repeat(64));
  needs.static.outputs['artifact-id'] = '456';
  needs.static.outputs['build-attempt'] = '2';
  assert.throws(
    () => gateEvidence(needs, { ...source, attempt: 2 }),
    /Re-run all jobs/,
  );
});

test('the gate rejects a future build and missing or failed required jobs', () => {
  const needs = successfulNeeds('d'.repeat(64));
  needs.static.outputs['build-attempt'] = '2';
  assert.throws(() => gateEvidence(needs, source), /Invalid build attempt/);
  for (const name of REQUIRED_JOBS)
    for (const result of [undefined, 'failure', 'cancelled', 'skipped']) {
      const failed = successfulNeeds('d'.repeat(64));
      failed[name].result = result;
      assert.throws(() => gateEvidence(failed, source), /did not succeed/);
    }
});

test('the gate rejects an independently mismatched consumer SHA', () => {
  const needs = successfulNeeds('d'.repeat(64));
  needs.performance.outputs['tested-sha'] = 'c'.repeat(40);
  assert.throws(() => gateEvidence(needs, source), /Re-run all jobs/);
});

test('untrusted build fields cannot override the expected release provenance', async (t) => {
  const { artifact, manifestDigest } = await fixture(t);
  const gate = await sealGate(
    artifact,
    successfulNeeds(manifestDigest),
    source,
  );
  const manifestPath = join(artifact, 'build-manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.sha = 'c'.repeat(40);
  const bytes = JSON.stringify(manifest);
  await writeFile(manifestPath, bytes);
  gate.build.sha = manifest.sha;
  gate.build.manifestDigest = hash(bytes);
  await writeFile(join(artifact, 'gate.json'), JSON.stringify(gate));
  await assert.rejects(
    verifyRelease(artifact, source),
    /Build sha does not match/,
  );
});

test('CLI publishes tested outputs only after verifying the actual tested directory', async (t) => {
  const { root, artifact, expected } = await fixture(t);
  const target = join(root, 'tested-dist');
  const output = join(root, 'outputs');
  await stageBuild(artifact, target, expected);
  const args = [
    resolve('scripts/release-artifact.mjs'),
    'verify-tested',
    artifact,
    target,
  ];
  const env = {
    ...process.env,
    GITHUB_REPOSITORY: source.repository,
    GITHUB_SHA: source.sha,
    GITHUB_RUN_ID: source.runId,
    GITHUB_RUN_ATTEMPT: '2',
    GITHUB_OUTPUT: output,
    BUILD_SHA: source.sha,
    BUILD_ATTEMPT: '1',
    BUILD_ARTIFACT_ID: '123',
    BUILD_MANIFEST_DIGEST: expected.manifestDigest,
  };
  await exec(process.execPath, args, { env });
  assert.equal(
    await readFile(output, 'utf8'),
    `tested-artifact-id=123\ntested-sha=${source.sha}\n`,
  );
  await writeFile(output, '');
  await writeFile(join(target, '_headers'), 'changed by a test');
  await assert.rejects(exec(process.execPath, args, { env }), /files differ/);
  assert.equal(await readFile(output, 'utf8'), '');
});
