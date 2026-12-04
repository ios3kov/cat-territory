import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  context,
  digest,
  id,
  releaseName,
  writeOutputs,
} from './release-artifact.mjs';

const WORKFLOW_PATH = '.github/workflows/verify.yml';
const requireValue = (condition, message) => {
  if (!condition) throw new Error(message);
};
function apiId(value, label) {
  requireValue(
    typeof value === 'string' || Number.isSafeInteger(value),
    `Invalid ${label}`,
  );
  return id(String(value), label);
}
function ownRepository(value, expected) {
  requireValue(
    value?.full_name === expected.repository &&
      apiId(value?.id, 'repository ID') === expected.repositoryId,
    'Release must originate in this repository',
  );
}

export function sourceFromEvent(event, repository, repositoryId) {
  const run = event?.workflow_run;
  requireValue(run, 'Expected a workflow_run event');
  const source = context({
    repository,
    repositoryId: id(repositoryId, 'own repository ID'),
    sha: run.head_sha,
    runId: apiId(run.id, 'source run ID'),
    attempt: run.run_attempt,
    workflowId: apiId(run.workflow_id, 'workflow ID'),
  });
  ownRepository(event.repository, source);
  ownRepository(run.repository, source);
  ownRepository(run.head_repository, source);
  requireValue(
    run.event === 'push' && run.head_branch === 'main',
    'Only a main push can deploy',
  );
  requireValue(
    run.status === 'completed' && run.conclusion === 'success',
    'Source workflow did not succeed',
  );
  return source;
}

export function verifyRun(run, workflow, source) {
  requireValue(
    workflow?.path === WORKFLOW_PATH &&
      apiId(workflow.id, 'workflow ID') === source.workflowId,
    'Source is not the expected verify workflow',
  );
  requireValue(
    apiId(run?.id, 'source run ID') === source.runId &&
      run.run_attempt === source.attempt,
    'Source run attempt does not match workflow_run',
  );
  requireValue(
    apiId(run.workflow_id, 'workflow ID') === source.workflowId &&
      (run.path === WORKFLOW_PATH || run.path?.startsWith(`${WORKFLOW_PATH}@`)),
    'Source run has another workflow',
  );
  ownRepository(run.repository, source);
  ownRepository(run.head_repository, source);
  requireValue(
    run.head_sha === source.sha &&
      run.head_branch === 'main' &&
      run.event === 'push',
    'Source run does not match the verified main commit',
  );
  requireValue(
    run.status === 'completed' && run.conclusion === 'success',
    'Source run attempt did not succeed',
  );
}

export function selectArtifact(artifacts, source) {
  const matches = artifacts.filter(
    (artifact) => artifact.name === releaseName(source),
  );
  requireValue(
    matches.length === 1,
    'Expected exactly one release bundle for this run attempt',
  );
  const artifact = matches[0];
  const artifactId = apiId(artifact.id, 'release artifact ID');
  requireValue(artifact.expired === false, 'Release artifact expired');
  const artifactDigest = digest(artifact.digest, 'release artifact digest');
  const run = artifact.workflow_run;
  requireValue(
    apiId(run?.id, 'artifact run ID') === source.runId &&
      apiId(run.repository_id, 'artifact repository ID') ===
        source.repositoryId &&
      apiId(run.head_repository_id, 'artifact head repository ID') ===
        source.repositoryId &&
      run.head_sha === source.sha &&
      run.head_branch === 'main',
    'Artifact provenance does not match the source run',
  );
  return { ...source, artifactId, artifactDigest };
}

// All URLs are derived from the trusted repository/run, never artifact contents.
// The attempt endpoint avoids confusing a later re-run with the triggering run.
export async function resolveRelease(event, repository, repositoryId, request) {
  const source = sourceFromEvent(event, repository, repositoryId);
  const base = `/repos/${source.repository}/actions`;
  const [workflow, run] = await Promise.all([
    request(`${base}/workflows/verify.yml`),
    request(`${base}/runs/${source.runId}/attempts/${source.attempt}`),
  ]);
  verifyRun(run, workflow, source);
  const artifacts = [];
  for (let page = 1; ; page += 1) {
    const result = await request(
      `${base}/runs/${source.runId}/artifacts?per_page=100&page=${page}`,
    );
    requireValue(
      Array.isArray(result?.artifacts),
      'Invalid artifact list response',
    );
    artifacts.push(...result.artifacts);
    if (result.artifacts.length < 100) break;
  }
  return selectArtifact(artifacts, source);
}

async function main() {
  if (process.argv[2] === '--help') {
    console.log(
      'resolve-release.mjs [release-source.json]: resolve the immutable bundle for GITHUB_EVENT_PATH using GITHUB_TOKEN (actions:read).',
    );
    return;
  }
  requireValue(process.env.GITHUB_TOKEN, 'Missing read-only GitHub token');
  const event = JSON.parse(
    await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'),
  );
  const request = async (path) => {
    const response = await fetch(`https://api.github.com${path}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(15000),
    });
    requireValue(
      response.ok,
      `GitHub provenance request failed (${response.status})`,
    );
    return response.json();
  };
  const source = await resolveRelease(
    event,
    process.env.GITHUB_REPOSITORY,
    process.env.GITHUB_REPOSITORY_ID,
    request,
  );
  await writeFile(
    resolve(process.argv[2] ?? 'release-source.json'),
    JSON.stringify(source, null, 2) + '\n',
  );
  await writeOutputs({ 'artifact-id': source.artifactId });
  console.log(
    `Resolved release artifact ${source.artifactId} from verify ${source.runId}/${source.attempt}`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
