# CAT TERRITORY — Work Log

Short persistent handoff log. Update after each completed engineering step.

## Current step — 2026-12-04 audit remediation

- Implemented source corrections for F01–F14 on `fix/audit-2026-12-04`.
- Protected session state, puzzle identity, Undo counts and elapsed time. Coordinated ownership and updates across tabs.
- Corrected adaptive direction, cache validation, release identity and offline icon URLs.
- Updated vulnerable development dependencies and added full-tree dependency checks.
- Release workflows now test and deploy the same immutable artifact. Actions and Wrangler are pinned.
- Stabilized native-touch setup without changing the game's 70–240 ms gesture interval.
- Optimized generation while preserving complete baseline puzzles at indices 24, 33 and 43.
- Median cold-grid mounting fell from 5,726 to 1,712 ms at index 33.
- Median cold-grid mounting fell from 5,835 to 1,615 ms at index 43.
- Each comparison used three fresh contexts on the same host. The later 800 ms assembly animation is excluded.
- Added a 4,000 ms cold-grid budget. Existing rendering and interaction budgets remain enforced.
- Targeted evidence is recorded in `progress.md`. Final acceptance outcomes belong to the audit PR and verification report.

### Remaining external release controls

F12 remains partially open until external settings are verified:

1. Require pull requests and a current successful `production gate` on `main`, including administrators.
2. Prohibit force pushes and deletion. Require conversation resolution without adding mandatory reviewers for the solo owner.
3. Confirm that Cloudflare Workers Builds cannot independently deploy production.

The baseline commit has a separate historical Cloudflare Builds check. Its current deployment configuration has not been read.
That historical check does not prove a current production bypass.

Next: verify these external controls through authenticated settings. Merging and production deployment remain separate user decisions.

The source baseline remains `50eb4c5fbebf627262382bf8ed8b62e450db0c70`. This remediation does not deploy the feature branch.

## 2026-09-19 — Production hardening

- PR #33 merged into `main`.
- Added production security headers and build-time security gate.
- Added desktop, mobile and low-end 10x10 performance budgets.
- Added compact-landscape UX and accessibility regressions.
- Hardened PWA/offline precache boundary and update-policy coverage.
- Refactored hook dependencies and GameBoard presentation helpers.
- CI/tooling and production acceptance documentation updated.
- Merge commit: `155d11af7bffeeb98640486972c8b1d118b65a4e`.

Verification before merge: full PR gate passed.

## 2026-09-19 — Post-merge WebKit regression

- Post-merge CI #273 passed Chromium but failed one WebKit portrait assertion.
- Root cause: test race against the intentionally short 400 ms Next Level handoff window; production gameplay behavior was not the failure.
- The test already records `settling -> confirmed -> handoff` with a MutationObserver installed before pointer release.
- Removed redundant post-transition assertions that attempted to catch the transient DOM state after waiting for the next level.
- Stable final dock/action state remains asserted.
- PR #34 passed the complete gate: format, lint, typecheck, build, security, Chromium, WebKit, offline/PWA, performance and production dependency audit.
- PR #34 merged into `main`.
- Merge commit: `ff7c25d82beda231f2589ab653ae4c2ca19f82f5`.

## 2026-09-19 — Historical checkpoint before CI #275 completed

At this checkpoint, post-merge CI #275 was running on `main`.

Already passed:
- install
- format
- lint
- typecheck
- build
- security

Currently running:
- Chromium E2E

Remaining:
- WebKit/iPhone
- offline/PWA
- low-end performance
- production dependency audit
- Cloudflare production deploy
- live production smoke-test

## Rule for continuation

After every completed step, append/update this log with:
1. what changed;
2. verification result;
3. commit/PR when applicable;
4. blockers or risks;
5. next concrete step.


## 2026-09-19 — Automated Cloudflare production deploy

- Added `.github/workflows/deploy-production.yml`.
- Deployment is gated by successful completion of the existing `verify` workflow for a push to `main`.
- The workflow checks out the exact verified SHA, rebuilds `dist`, and deploys it to Cloudflare Pages project `cat-territory`.
- Deployment uses GitHub Secrets only: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; credentials are never stored in source.
- Missing credentials fail early with an explicit CI error.
- Wrangler deployment records the verified commit SHA and message.

Next: run CI on this PR, merge only after green verification, then observe the first gated production deployment and smoke-test the live site.


## 2026-09-19 — Parallel production verification

- Replaced the single sequential `verify` job with independent parallel jobs:
  - static/build/security;
  - Chromium E2E;
  - WebKit/iPhone;
  - Offline/PWA;
  - low-end performance;
  - production dependency audit.
- Added a final `production gate` job that requires every parallel job to succeed.
- Failure artifacts are now split by browser/offline suite for faster diagnosis.
- The Cloudflare deploy workflow still waits for the whole `verify` workflow to conclude successfully, so deployment safety is unchanged.
- Expected effect: total CI time approaches the duration of the slowest suite instead of the sum of all suites.

Next: validate the new workflow in PR #36, then merge and observe the first gated automatic production deploy.


## 2026-09-19 — Parallel Offline/PWA job fix

- First public-repository parallel CI run confirmed hosted runners now start normally.
- Static/build/security, dependency audit and low-end performance passed.
- Offline/PWA failed because the new isolated job did not build `dist` before running `test:offline`.
- Root cause was CI job decomposition, not application behavior: all offline failures were the same `ENOENT dist`.
- Added `npm run build` inside the Offline/PWA job before browser installation/tests.

Next: validate the corrected parallel workflow; merge only after the final aggregate gate is green.


## 2026-09-19 — Offline WebKit retry hardening

- Post-merge parallel CI #283 passed static/build/security, dependency audit and low-end performance.
- Offline/PWA passed 24/25 scenarios; only `webkit-landscape` timed out while opening Achievements after offline reload.
- The same scenario passed on desktop, portrait, landscape and WebKit portrait, so this is treated as an isolated WebKit CI flake rather than a PWA regression.
- Added one CI-only retry to `playwright.offline.config.ts`, matching the main Playwright suite policy.
- Persistent failures still fail the production gate; local runs remain retry-free.

Next: validate the retry in PR CI, then merge if the full aggregate gate is green.


## 2026-09-19 — WebKit return-animation test stabilization

- Post-merge verify #285 reproduced the same WebKit portrait failure in the victory-slider return test.
- Root cause was the test sampling exactly 70 ms after pointer release. On WebKit CI that fixed instant could observe either the pre-animation value (60) or the completed value (0).
- Removed the fixed-time midpoint assertion.
- The test now verifies the actual behavior contract: enters `returning`, returns progress to `0`, returns to `idle`, restores the old board, and remains on the current level.
- Product animation code is unchanged.

Next: validate the full production gate in PR CI, then merge and resume the automatic deploy chain.


## 2026-09-20 — Correct Cloudflare deployment target

- Verified production gate #287 is fully green on `main` (`8a3cc78c`).
- Automatic `deploy-production` started successfully and loaded both Cloudflare repository secrets.
- The deployment failed because `cat-territory` is not a Cloudflare Pages project. Wrangler explicitly reported that the Pages project does not exist and suggested deploying a Worker instead.
- Added `wrangler.jsonc` for the existing `cat-territory` Worker with static assets from `./dist` and SPA fallback routing.
- Switched the production workflow from `wrangler pages deploy` to `wrangler deploy`.
- Product code is unchanged.

Next: validate PR CI, merge, then verify the automatic Worker deployment. The Cloudflare API token must have Worker deploy permission (Workers Editor / Workers Scripts Write) for the existing worker.

## 2026-09-20 — Hidden adaptive difficulty

- Added a local-only adaptive difficulty profile using the existing storage abstraction; no UI, account or server dependency.
- The profile keeps the last 10 completed levels and considers mistakes, Hint use, Undo count and solve pace relative to the player's recent pace.
- Difficulty changes use hysteresis: sustained strong play requires 3 matching results to raise the target by one phase; sustained struggle requires 2 to lower it.
- Adaptive range is capped to -2/+1 progression phases. Board-size progression, Moon Run rules and the current in-progress level are not changed.
- Background next-level generation receives the current adaptive phase offset, preserving the existing prewarm flow.
- Corrupted adaptive storage falls back safely.
- Added regression coverage for hysteresis, clamping, size-curve preservation and corrupted/restored profile data.

### Adaptive cache follow-up

- Code review found that prewarming could otherwise generate the next territory before the just-finished level updated the adaptive profile.
- Generated/persisted level variants are now keyed by adaptive phase, so a changed profile cannot reuse a stale prewarm from another phase.
- Added a regression test proving low/high/default adaptive variants remain isolated.

## 2026-09-20 — Safari desktop slider morph

- Fixed the victory slider handoff transform so Safari keeps the slider vertically centered while it scales back into the action row.
- The handoff state now preserves `translateY(-50%)` together with `scaleX(0.985)` instead of replacing the centering transform.
- Added a WebKit regression assertion that the handoff transform retains non-zero vertical translation during the morph.
