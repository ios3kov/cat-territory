import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseName } from './release-artifact.mjs';
import {
  resolveRelease,
  selectArtifact,
  sourceFromEvent,
  verifyRun,
} from './resolve-release.mjs';

function fixture() {
  const repository = { id: 100, full_name: 'example/cats' };
  const run = {
    id: 42,
    run_attempt: 2,
    workflow_id: 11,
    path: '.github/workflows/verify.yml@main',
    repository: { ...repository },
    head_repository: { ...repository },
    head_sha: 'a'.repeat(40),
    head_branch: 'main',
    event: 'push',
    status: 'completed',
    conclusion: 'success',
  };
  const event = structuredClone({ repository, workflow_run: run });
  const workflow = { id: 11, path: '.github/workflows/verify.yml' };
  const source = sourceFromEvent(event, 'example/cats', '100');
  const artifact = {
    id: 123,
    name: releaseName(source),
    expired: false,
    digest: `sha256:${'b'.repeat(64)}`,
    workflow_run: {
      id: 42,
      repository_id: 100,
      head_repository_id: 100,
      head_sha: source.sha,
      head_branch: 'main',
    },
  };
  return { run, event, workflow, source, artifact };
}

test('resolves only the exact successful run attempt and its unique immutable release bundle', async () => {
  const { run, event, workflow, artifact, source } = fixture();
  const paths = [];
  const request = async (path) => {
    paths.push(path);
    if (path.endsWith('/workflows/verify.yml')) return workflow;
    if (path.endsWith('/runs/42/attempts/2')) return run;
    if (path.endsWith('/artifacts?per_page=100&page=1'))
      return {
        artifacts: [
          {
            ...artifact,
            id: 122,
            name: releaseName({ ...source, attempt: 1 }),
          },
          artifact,
        ],
      };
    throw new Error(`Unexpected API request: ${path}`);
  };
  const result = await resolveRelease(event, 'example/cats', '100', request);
  assert.equal(result.artifactId, '123');
  assert.equal(result.attempt, 2);
  assert.ok(paths.includes('/repos/example/cats/actions/runs/42/attempts/2'));
});

test('accepts documented workflow paths both with and without @ref', () => {
  const { run, workflow, source } = fixture();
  verifyRun(run, workflow, source);
  verifyRun({ ...run, path: '.github/workflows/verify.yml' }, workflow, source);
});

test('paginates artifact history to find the exact gate attempt', async () => {
  const { run, event, workflow, artifact } = fixture();
  const request = async (path) => {
    if (path.endsWith('/workflows/verify.yml')) return workflow;
    if (path.endsWith('/attempts/2')) return run;
    if (path.endsWith('page=1'))
      return {
        artifacts: Array.from({ length: 100 }, (_, i) => ({
          name: `old-${i}`,
        })),
      };
    if (path.endsWith('page=2')) return { artifacts: [artifact] };
    throw new Error(`Unexpected request: ${path}`);
  };
  assert.equal(
    (await resolveRelease(event, 'example/cats', '100', request)).artifactId,
    '123',
  );
});

for (const [name, mutate] of [
  [
    'fork',
    (event) => {
      event.workflow_run.head_repository.id = 999;
    },
  ],
  [
    'other repository',
    (event) => {
      event.repository.full_name = 'another/repo';
    },
  ],
  [
    'pull request',
    (event) => {
      event.workflow_run.event = 'pull_request';
    },
  ],
  [
    'other branch',
    (event) => {
      event.workflow_run.head_branch = 'dev';
    },
  ],
  [
    'failed run',
    (event) => {
      event.workflow_run.conclusion = 'failure';
    },
  ],
  [
    'unfinished run',
    (event) => {
      event.workflow_run.status = 'in_progress';
    },
  ],
])
  test(`rejects ${name} before querying or downloading artifacts`, async () => {
    const { event } = fixture();
    mutate(event);
    let requests = 0;
    await assert.rejects(
      resolveRelease(event, 'example/cats', '100', async () => {
        requests += 1;
      }),
    );
    assert.equal(requests, 0);
  });

for (const [name, mutate] of [
  [
    'workflow ID',
    (run) => {
      run.workflow_id = 22;
    },
  ],
  [
    'workflow path',
    (run) => {
      run.path = '.github/workflows/other.yml@main';
    },
  ],
  [
    'run ID',
    (run) => {
      run.id = 99;
    },
  ],
  [
    'run attempt',
    (run) => {
      run.run_attempt = 3;
    },
  ],
  [
    'SHA',
    (run) => {
      run.head_sha = 'c'.repeat(40);
    },
  ],
  [
    'branch',
    (run) => {
      run.head_branch = 'dev';
    },
  ],
  [
    'repository ID',
    (run) => {
      run.repository.id = 999;
    },
  ],
  [
    'conclusion',
    (run) => {
      run.conclusion = 'cancelled';
    },
  ],
])
  test(`rejects API run with another ${name}`, () => {
    const { run, workflow, source } = fixture();
    mutate(run);
    assert.throws(() => verifyRun(run, workflow, source));
  });

test('rejects an unexpected canonical workflow even when the run claims the correct path', () => {
  const { run, source, workflow } = fixture();
  assert.throws(
    () => verifyRun(run, { ...workflow, id: 22 }, source),
    /expected verify workflow/,
  );
  assert.throws(
    () =>
      verifyRun(
        run,
        { ...workflow, path: '.github/workflows/other.yml' },
        source,
      ),
    /expected verify workflow/,
  );
});

test('rejects missing and ambiguous release bundles', () => {
  const { artifact, source } = fixture();
  assert.throws(() => selectArtifact([], source), /exactly one/);
  assert.throws(
    () => selectArtifact([artifact, { ...artifact, id: 124 }], source),
    /exactly one/,
  );
  assert.throws(
    () =>
      selectArtifact(
        [{ ...artifact, name: releaseName({ ...source, attempt: 1 }) }],
        source,
      ),
    /exactly one/,
  );
});

for (const [name, mutate] of [
  [
    'expired',
    (artifact) => {
      artifact.expired = true;
    },
  ],
  [
    'invalid ID',
    (artifact) => {
      artifact.id = '../wrong';
    },
  ],
  [
    'missing digest',
    (artifact) => {
      delete artifact.digest;
    },
  ],
  [
    'another run',
    (artifact) => {
      artifact.workflow_run.id = 99;
    },
  ],
  [
    'another repository',
    (artifact) => {
      artifact.workflow_run.repository_id = 999;
    },
  ],
  [
    'fork source',
    (artifact) => {
      artifact.workflow_run.head_repository_id = 999;
    },
  ],
  [
    'another SHA',
    (artifact) => {
      artifact.workflow_run.head_sha = 'c'.repeat(40);
    },
  ],
  [
    'another branch',
    (artifact) => {
      artifact.workflow_run.head_branch = 'dev';
    },
  ],
])
  test(`rejects artifact with ${name}`, () => {
    const { artifact, source } = fixture();
    mutate(artifact);
    assert.throws(() => selectArtifact([artifact], source));
  });
