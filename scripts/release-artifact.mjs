import { createHash } from 'node:crypto';
import {
  appendFile,
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const REQUIRED_JOBS = [
  'static',
  'chromium',
  'webkit',
  'offline',
  'performance',
  'audit',
];
export const MANIFEST_FILE = 'build-manifest.json';
export const GATE_FILE = 'gate.json';
const REQUIRED_FILES = [
  'index.html',
  'sw.js',
  '_headers',
  'manifest.webmanifest',
];
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const object = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const requireValue = (condition, message) => {
  if (!condition) throw new Error(message);
};

export function id(value, label = 'id') {
  requireValue(
    typeof value === 'string' && /^[1-9]\d*$/.test(value),
    `Invalid ${label}`,
  );
  return value;
}

export function digest(value, label = 'digest') {
  requireValue(
    typeof value === 'string' && /^(sha256:)?[a-f0-9]{64}$/.test(value),
    `Invalid ${label}`,
  );
  return value.replace(/^sha256:/, '');
}

export function context(value) {
  requireValue(object(value), 'Missing release context');
  requireValue(
    typeof value.repository === 'string' &&
      /^[\w.-]+\/[\w.-]+$/.test(value.repository),
    'Invalid repository',
  );
  requireValue(
    typeof value.sha === 'string' && /^[a-f0-9]{40}$/.test(value.sha),
    'Invalid commit SHA',
  );
  id(value.runId, 'run ID');
  requireValue(
    Number.isSafeInteger(value.attempt) && value.attempt > 0,
    'Invalid run attempt',
  );
  return value;
}

export function environmentContext(env = process.env) {
  return context({
    repository: env.GITHUB_REPOSITORY,
    sha: env.GITHUB_SHA,
    runId: env.GITHUB_RUN_ID,
    attempt: Number(env.GITHUB_RUN_ATTEMPT),
  });
}

export const buildName = (source) =>
  `build-${source.sha}-${source.runId}-${source.attempt}`;
export const releaseName = (source) =>
  `release-${source.sha}-${source.runId}-${source.attempt}`;

function validPath(path) {
  return (
    typeof path === 'string' &&
    path.length > 0 &&
    !/[\\:\0]/.test(path) &&
    path
      .split('/')
      .every((part) => part.length > 0 && part !== '.' && part !== '..')
  );
}

async function directory(path) {
  requireValue(
    (await lstat(path)).isDirectory(),
    `Expected a directory: ${path}`,
  );
}

async function filesIn(root) {
  await directory(root);
  const files = [];
  async function visit(relative = '') {
    for (const name of (await readdir(join(root, relative))).sort()) {
      const path = relative ? `${relative}/${name}` : name;
      requireValue(validPath(path), `Unsafe artifact path: ${path}`);
      const entry = await lstat(join(root, path));
      if (entry.isDirectory()) await visit(path);
      else {
        requireValue(
          entry.isFile(),
          `Artifact must contain regular files, not links: ${path}`,
        );
        const bytes = await readFile(join(root, path));
        files.push({ path, size: bytes.length, sha256: hash(bytes) });
      }
    }
  }
  await visit();
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

async function emptyDirectory(path) {
  await mkdir(path, { recursive: true });
  await directory(path);
  requireValue(
    (await readdir(path)).length === 0,
    `Artifact destination must be empty: ${path}`,
  );
}

async function readJsonFile(path) {
  requireValue(
    (await lstat(path)).isFile(),
    `Expected a regular JSON file: ${path}`,
  );
  const bytes = await readFile(path);
  return { value: JSON.parse(bytes.toString('utf8')), sha256: hash(bytes) };
}

function verifyManifest(manifest, expected) {
  requireValue(
    object(manifest) && manifest.schemaVersion === 1,
    'Unsupported build manifest',
  );
  const source = context({ ...manifest, attempt: manifest.buildAttempt });
  for (const field of ['repository', 'sha', 'runId'])
    requireValue(
      source[field] === expected[field],
      `Build ${field} does not match this workflow`,
    );
  requireValue(
    source.attempt === expected.buildAttempt,
    'Build attempt does not match the selected artifact',
  );
  requireValue(
    Array.isArray(manifest.files) && manifest.files.length > 0,
    'Missing artifact file list',
  );
  const paths = new Set();
  for (const file of manifest.files) {
    requireValue(object(file) && validPath(file.path), 'Invalid manifest path');
    requireValue(
      !paths.has(file.path),
      `Duplicate manifest path: ${file.path}`,
    );
    requireValue(
      Number.isSafeInteger(file.size) && file.size >= 0,
      `Invalid file size: ${file.path}`,
    );
    requireValue(
      digest(file.sha256) === file.sha256,
      `Invalid file hash: ${file.path}`,
    );
    paths.add(file.path);
  }
  for (const path of REQUIRED_FILES)
    requireValue(paths.has(path), `Missing required asset: ${path}`);
}

// distDirectory is the directory actually tested. Consumers verify root dist
// after their tests, not only the untouched downloaded copy.
export async function verifyBuild(
  artifactDirectory,
  expected,
  distDirectory = join(artifactDirectory, 'dist'),
  allowGate = false,
) {
  await directory(artifactDirectory);
  await directory(join(artifactDirectory, 'dist'));
  const names = (await readdir(artifactDirectory)).sort();
  const allowed = [
    'dist',
    MANIFEST_FILE,
    ...(allowGate ? [GATE_FILE] : []),
  ].sort();
  requireValue(
    JSON.stringify(names) === JSON.stringify(allowed),
    'Unexpected files in artifact wrapper',
  );
  const { value: manifest, sha256: manifestDigest } = await readJsonFile(
    join(artifactDirectory, MANIFEST_FILE),
  );
  verifyManifest(manifest, expected);
  if (expected.manifestDigest)
    requireValue(
      manifestDigest === digest(expected.manifestDigest),
      'Build manifest digest mismatch',
    );
  const actual = await filesIn(distDirectory);
  requireValue(
    JSON.stringify(actual) === JSON.stringify(manifest.files),
    'Artifact files differ from the verified build',
  );
  return { manifest, manifestDigest };
}

export async function createBuild(distDirectory, artifactDirectory, source) {
  context(source);
  const files = await filesIn(distDirectory);
  const manifest = {
    schemaVersion: 1,
    repository: source.repository,
    sha: source.sha,
    runId: source.runId,
    buildAttempt: source.attempt,
    files,
  };
  const expected = { ...source, buildAttempt: source.attempt };
  verifyManifest(manifest, expected);
  await emptyDirectory(artifactDirectory);
  await cp(distDirectory, join(artifactDirectory, 'dist'), { recursive: true });
  await writeFile(
    join(artifactDirectory, MANIFEST_FILE),
    JSON.stringify(manifest, null, 2) + '\n',
  );
  return verifyBuild(artifactDirectory, expected);
}

export async function stageBuild(artifactDirectory, targetDirectory, expected) {
  await verifyBuild(artifactDirectory, expected);
  await emptyDirectory(targetDirectory);
  await cp(join(artifactDirectory, 'dist'), targetDirectory, {
    recursive: true,
  });
  return verifyBuild(artifactDirectory, expected, targetDirectory);
}

function validateBinding(build, consumers, checks, source) {
  context(source);
  requireValue(
    object(build) && object(consumers) && object(checks),
    'Missing production gate evidence',
  );
  id(build.artifactId, 'build artifact ID');
  digest(build.artifactDigest, 'build artifact digest');
  digest(build.manifestDigest, 'manifest digest');
  requireValue(
    Number.isSafeInteger(build.buildAttempt) &&
      build.buildAttempt > 0 &&
      build.buildAttempt <= source.attempt,
    'Invalid build attempt for this gate',
  );
  for (const name of REQUIRED_JOBS)
    requireValue(
      checks[name] === 'success',
      `Required production check did not succeed: ${name}`,
    );
  for (const name of ['offline', 'performance']) {
    requireValue(
      object(consumers[name]) &&
        consumers[name].artifactId === build.artifactId &&
        consumers[name].sha === source.sha,
      `${name} tested another artifact or SHA. Re-run all jobs.`,
    );
  }
  return build;
}

export function gateEvidence(needs, source) {
  context(source);
  requireValue(object(needs), 'Missing workflow job results');
  const checks = Object.fromEntries(
    REQUIRED_JOBS.map((name) => [name, needs[name]?.result]),
  );
  const outputs = needs.static?.outputs;
  requireValue(
    object(outputs) && outputs.sha === source.sha,
    'Static build SHA does not match this workflow',
  );
  const build = {
    artifactId: outputs['artifact-id'],
    artifactDigest: digest(outputs['artifact-digest'], 'build artifact digest'),
    buildAttempt: Number(outputs['build-attempt']),
    manifestDigest: digest(outputs['manifest-digest'], 'manifest digest'),
  };
  const consumers = Object.fromEntries(
    ['offline', 'performance'].map((name) => [
      name,
      {
        artifactId: needs[name]?.outputs?.['tested-artifact-id'],
        sha: needs[name]?.outputs?.['tested-sha'],
      },
    ]),
  );
  validateBinding(build, consumers, checks, source);
  return {
    schemaVersion: 1,
    repository: source.repository,
    sha: source.sha,
    runId: source.runId,
    gateAttempt: source.attempt,
    build,
    consumers,
    checks,
  };
}

export async function sealGate(artifactDirectory, needs, source) {
  const gate = gateEvidence(needs, source);
  await verifyBuild(artifactDirectory, {
    ...source,
    buildAttempt: gate.build.buildAttempt,
    manifestDigest: gate.build.manifestDigest,
  });
  await writeFile(
    join(artifactDirectory, GATE_FILE),
    JSON.stringify(gate, null, 2) + '\n',
  );
  await verifyRelease(artifactDirectory, source);
  return gate;
}

export async function verifyRelease(artifactDirectory, expected) {
  context(expected);
  await directory(artifactDirectory);
  const { value: gate } = await readJsonFile(
    join(artifactDirectory, GATE_FILE),
  );
  requireValue(
    object(gate) && gate.schemaVersion === 1,
    'Unsupported production gate record',
  );
  for (const field of ['repository', 'sha', 'runId'])
    requireValue(
      gate[field] === expected[field],
      `Gate ${field} does not match the triggering run`,
    );
  requireValue(
    gate.gateAttempt === expected.attempt,
    'Gate attempt does not match workflow_run.run_attempt',
  );
  validateBinding(gate.build, gate.consumers, gate.checks, expected);
  await verifyBuild(
    artifactDirectory,
    {
      ...expected,
      buildAttempt: gate.build.buildAttempt,
      manifestDigest: gate.build.manifestDigest,
    },
    undefined,
    true,
  );
  return gate;
}

export async function writeOutputs(values, file = process.env.GITHUB_OUTPUT) {
  if (file)
    await appendFile(
      file,
      Object.entries(values)
        .map(([key, value]) => `${key}=${value}\n`)
        .join(''),
    );
}

function consumerContext(env = process.env) {
  const source = environmentContext(env);
  requireValue(
    env.BUILD_SHA === source.sha,
    'Selected build SHA does not match this consumer',
  );
  const buildAttempt = Number(env.BUILD_ATTEMPT);
  requireValue(
    Number.isSafeInteger(buildAttempt) &&
      buildAttempt > 0 &&
      buildAttempt <= source.attempt,
    'Invalid selected build attempt',
  );
  return {
    ...source,
    artifactId: id(env.BUILD_ARTIFACT_ID, 'selected build artifact ID'),
    buildAttempt,
    manifestDigest: digest(
      env.BUILD_MANIFEST_DIGEST,
      'selected manifest digest',
    ),
  };
}

async function main() {
  const [command, first, second] = process.argv.slice(2);
  if (command === '--help') {
    console.log(
      'create [dist] [release-build] | stage [release-input] [dist] | verify-tested [release-input] [dist] | check-gate | seal-gate [release-input] | verify-release [release-input] [release-source.json]',
    );
    return;
  }
  if (command === 'create') {
    const source = environmentContext();
    const result = await createBuild(
      resolve(first ?? 'dist'),
      resolve(second ?? 'release-build'),
      source,
    );
    await writeOutputs({
      sha: source.sha,
      'build-attempt': source.attempt,
      'manifest-digest': result.manifestDigest,
      'artifact-name': buildName(source),
    });
    console.log(
      `Build manifest verified: ${result.manifest.files.length} files`,
    );
  } else if (command === 'stage' || command === 'verify-tested') {
    const selected = consumerContext();
    const artifact = resolve(first ?? 'release-input');
    const target = resolve(second ?? 'dist');
    if (command === 'stage') await stageBuild(artifact, target, selected);
    else {
      await verifyBuild(artifact, selected, target);
      await writeOutputs({
        'tested-artifact-id': selected.artifactId,
        'tested-sha': selected.sha,
      });
    }
    console.log(`Verified tested dist for artifact ${selected.artifactId}`);
  } else if (command === 'check-gate' || command === 'seal-gate') {
    const source = environmentContext();
    const needs = JSON.parse(process.env.NEEDS_JSON ?? 'null');
    const gate =
      command === 'seal-gate'
        ? await sealGate(resolve(first ?? 'release-input'), needs, source)
        : gateEvidence(needs, source);
    await writeOutputs({
      'artifact-id': gate.build.artifactId,
      'release-name': releaseName(source),
    });
    console.log(
      `Production gate ${source.runId}/${source.attempt} binds build ${gate.build.artifactId}`,
    );
  } else if (command === 'verify-release') {
    const { value: source } = await readJsonFile(
      resolve(second ?? 'release-source.json'),
    );
    await verifyRelease(resolve(first ?? 'release-input'), source);
    console.log(
      `Release bundle matches verified run ${source.runId}/${source.attempt}`,
    );
  } else throw new Error('Unknown command. Run with --help.');
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
