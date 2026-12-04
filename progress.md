Original prompt: исправляй все одну за одной

# Audit fixes — 4 December 2026

Base: `50eb4c5fbebf627262382bf8ed8b62e450db0c70`.
Branch: `fix/audit-2026-12-04`.

Implement and verify F01–F14 in order. Preserve gameplay and mobile input.
No merge to main or production deployment is included.
Use the existing Playwright suites and targeted regression cases.

| Finding | State | Verification |
|---|---|---|
| F01: transient wrong cat saved | Fixed | 18 browser cases; keyboard/touch at 0/300/500ms; visual smoke passed |
| F02: stale tab overwrite | Fixed | Browser-owned single writer; handoff flush; 9 Chromium and 10 WebKit cases; visual smoke |
| F03: active puzzle variant changes | Fixed | Full puzzle pin; owner-only completion; 20 combined Chromium and 18 WebKit cases; lint/typecheck; visual smoke |
| F04: reversed adaptation | Fixed | 10 phases; 31 actual variants across 5–10 cells per side; exact base JSON; 10 Chromium identity cases |
| F05: Undo count lost | Fixed | 5 Chromium and 10 WebKit cases; resume, handoff, legacy, Restart, invalid metadata; visual smoke |
| F06: hidden time lost | Fixed | 12 combined Chromium and 10 WebKit cases; frozen ticks, update/pagehide/handoff, victory/records/next; visual smoke |
| F07: update interrupts another tab | Fixed | All-client agreement; 12 Chromium and 12 WebKit safety cases; 25 offline matrix cases; retries 0 |
| F08: headers excluded from release | Fixed | All three hosting controls affect release; 4 Chromium and 4 WebKit cases; offline navigation policy |
| F09: invalid cache metadata | Fixed | 17 Chromium and 4 WebKit cases; cold corruption, pin recovery, retained moves; lint/typecheck |
| F10: offline icon URL mismatch | Fixed | Exact icon URLs in precache; offline decoding in Chromium/WebKit; unlisted query rejected |
| F11: vulnerable development tools | Fixed | Full npm audit 15 affected packages → 0; production audit 0; build/lint/typecheck/security and visual smoke |
| F12: release hardening | Code complete; external controls open | 50 release regressions, immutable build consumed by checks, pinned tooling; main protection and Cloudflare Builds settings require authenticated verification |
| F13: WebKit instability | Fixed | Shared native-touch Clock helper; Chromium 89 pass/10 skip; WebKit 60 pass/6 skip; former failures repeat3 6/6; retries 0 |
| F14: cold 10×10 generation | Fixed | Exact baseline JSON;9 solver/adaptation cases;6 before/after cold samples;4s DOM budget |

Audit reproductions and baseline logs remain in the sibling `audit-work` directory.

## F03 notes

- Activation saves the full puzzle before play; background preparation never replaces the active puzzle.
- New sessions include puzzle identity. Legacy sessions search compatible v5 cached variants and preserve the original payload.
- Legacy saves without geometry can be ambiguous. A compatible board does not prove the original puzzle.
- Unmatched saves show a recovery notice. Failed backups prevent replacing or clearing the original payload.
- Completion updates adaptation and achievements only for the owner's first result. A finished board remains persistable until victory commits.
- `readLegacyGenerated` intentionally keeps v5 keys independent of future adaptive cache versions for F04 migration.
- Targeted validation: `e2e/puzzle-identity.spec.ts`, 9/9 Chromium passed in 8.5s; `npm run lint` and `npm run typecheck` passed.
- Test log: `../audit-work/fixes/f03-tests.log`. Browser output: `../audit-work/fixes/f03-results`.

- F03 integration: F01–F03 combined Chromium 20/20; F03 WebKit 18/18; visual smoke 25 cells, no console errors.

## F04 notes

- Adaptation follows difficulty-ranked coefficients while offset zero keeps the original progression wave.
- Candidate selection uses the same offset-zero normalizer for every variant, preserving the shape penalty's weight.
- Only nonzero adaptive caches use `adaptive-v2` keys. Base v5 caches, pinned puzzle payloads and v5 recovery reads remain compatible.
- Five focused logic tests passed: all phases, shape-penalty regression, 31 real variants across sizes 5–10, full baseline JSON and cache versioning.
- Full serialized levels at indices 24, 33 and 43 match the `50eb4c5` SHA256 baselines exactly.
- All 10 Chromium identity cases passed, including nonzero v5 recovery followed by profile changes, cache removal and reload.
- The first combined run exposed an outdated test fixture: the corrected +1 variant at index 13 now matches the base geometry.
- The legacy fixture now contains the actual `50eb4c5` v5 puzzle, independent of future generator changes. The identity suite passed after that correction.
- `npm run lint` and `npm run typecheck` passed. Product edits are limited to `src/infiniteLevels.ts`.
- Logs: `../fix-work/logs/f04-focused.log`, `f04-identity.log`, `f04-lint.log`, `f04-typecheck.log`.

## F05 notes

Undo count persists independently of board history. Legacy and invalid counters normalize to zero without discarding valid moves. Restart resets the counter; restored sessions and handoff retain it. Three Undo actions survive reload and contribute to the completion result. Lint/typecheck and visual smoke passed.

## F06 notes

A stable clock reader calculates elapsed time at every save. Victory stops the clock once and uses the same final seconds for score, records, adaptation and telemetry. Stopped transitions run after commit, not during render. Tests advance wall time without running timer callbacks, check repeated saves, and verify Restart and next-level resets. Legacy unstarted clocks retain their elapsed value. Lint/typecheck and visual smoke passed.

## F07 notes

- Protocol v2 asks every scoped window to prepare before activation. Each reply uses a port bound to that client.
- Quiet time, held pointers, composition and editable fields block readiness and reload. Element blur does not clear held pointers.
- A cancelable save precedes READY and reload. Session failures and recovery-backup failures veto both steps.
- Preparation preserves GameOwnership. Persistence still reads fresh elapsed seconds and saves the Undo count.
- A late client restarts agreement. Unresponsive clients never authorize activation through a timeout.
- Old release caches remain until every current document reports the active release. Older documents can load their cached lazy modules.
- Installation, activation and cleanup share a cache lock. Cleanup rechecks the active worker before deletion, including rollback races.
- Legacy messages without protocol remain waiting. The first upgrade from the legacy worker requires closing every legacy window.
- The initial offline fixture copies the published dist byte-for-byte. Only separate release copies change assets or test metadata.
- Chromium passed 12 safety cases; WebKit portrait passed the same 12. The five existing scenarios passed all five projects: 25/25.
- All browser checks used retries 0. Build, lint, typecheck, security checks and scoped formatting passed.
- Main pointer/blur and ownership tests use native mouse events. Composition, after-READY input and hidden lifecycle races are simulated explicitly.
- Logs: `../fix-work/logs/f07-focused.log`, `f07-hidden-handoff.log`, `f07-webkit-safety.log`, `f07-offline.log`.
- F08 header hashing and F10 query-bearing icons were completed separately below.

## F08 notes

- Release hashing includes `_headers`, `_redirects` and `_routes.json`; these files never enter the precache list.
- Length-delimited records include paths, byte lengths and bytes. Normalized document metadata keeps repeated builds identical.
- A headers-only release updates the actual offline navigation response in Chromium and WebKit. Tests inspect reload responses, not a network fetch.
- Eight focused cases passed with retries 0. Build, security check and scoped formatting passed.
- The loopback HTTP fixture applies the hosting policy except its HTTPS transport directive. Production headers and built artifact bytes remain unchanged. HTTPS transport behavior is not claimed by this test.
- Log: `../fix-work/logs/f08-tests.log`.

## F09 notes

- Shared validation checks names, difficulty labels, safe integer analysis counters and index-specific chapter/source/special metadata before rendering.
- Current and legacy cache readers remove only the rejected key, including malformed JSON and empty strings. Failed removal still returns a cache miss.
- Generator selection, base v5 keys, adaptive-v2 keys, legacy v5 keys and pin schema remain unchanged.
- Valid pinned puzzles retain priority over corrupted generated caches. An invalid pin can recover the same geometry and saved moves from a compatible valid cache.
- A damaged pin without another compatible copy still follows F03's session backup path; metadata validation does not reconstruct missing puzzle data.
- Chromium passed all seven F09 cases and all ten existing puzzle-identity cases. WebKit portrait passed the four browser cases; three pure cases intentionally run only in Chromium.
- Cold corruption tests exercise real Worker regeneration for an object name and a Moon Run with null difficulty. Both preserve the exact expected base puzzle after recovery and reload.
- Pin tests retain cats, X marks, history, elapsed time, mistakes, hint usage and Undo count. Current and legacy readers preserve unrelated saves and pins.
- All browser runs used retries 0. Lint, typecheck, scoped formatting and diff checks passed.
- Logs: `../fix-work/logs/f09-chromium.log`, `f09-webkit.log`, `f09-lint.log`, `f09-typecheck.log`, `f09-format.log`.

## F10 notes

- Precache includes each local manifest icon URL with its exact query. Physical bytes are hashed once; the complete URL list also affects release identity.
- The existing versioned manifest URL stays unchanged. Generated `public/icon-180.png` is ignored; the tracked base64 source still creates it.
- PNG and SVG load after an offline navigation without a manual online image request. Chromium clears its HTTP cache while keeping CacheStorage. WebKit loses the server connection; fixture responses use no-store.
- An unlisted icon query fails offline, confirming that the worker does not globally ignore query strings.
- Ten combined F08/F10 checks passed across Chromium and WebKit with retries 0. Build, security and scoped formatting passed.
- Log: `../fix-work/logs/f10-tests.log`.

## F11 notes

- Updated ESLint to 10.16.0, typescript-eslint to 8.74.0 and Vite to 6.4.6. Compatible transitive updates remove all currently reported advisories.
- No forced major overrides or `npm audit fix --force` were used. Runtime React dependencies remain unchanged.
- The initially considered Vite 6.4.4 itself has GHSA-8g5g-mxqh-grgj. The final locked 6.4.6 passes the full audit.
- Before: 15 affected development packages (1 critical, 4 high, 10 moderate). After: 0 across the full tree; production audit also 0. These counts describe affected packages, not distinct exploits.
- CI now runs both `audit:prod` and the full `audit:all` at moderate severity.
- Format, lint, typecheck, build, security check and a 25-cell visual smoke passed. Final browser suites run after the remaining fixes.
- Evidence: `../fix-work/dependency-audit-before.json`, `dependency-audit-after-f11.json`, `dependency-paths-after-f11.json` and `logs/f11-*.log`.

## F12 notes

- Code complete. The static job builds once and uploads an immutable build artifact with a SHA256 manifest.
- Offline and performance jobs download that artifact by ID. They validate and copy only its dist, then validate the actual tested root dist again.
- The production gate requires every check and matching build IDs and SHAs. It binds the original build attempt to the current gate attempt.
- A partial rerun can reuse the same checked build. A newly rebuilt artifact cannot reuse old consumer results; the gate requests a full rerun.
- Deploy resolves the exact successful verify run attempt through GitHub. Repository, workflow, main push, SHA, artifact ID, expiry and digest checks precede bundle validation.
- Downloaded artifacts stay isolated from scripts and configuration. Manifest checks reject changed, missing, extra, unsafe or linked files.
- Actions use verified full commit SHAs. Checkout does not persist credentials. Deploy uses locked Wrangler 4.171.0 without installation or rebuilding; only its final step receives Cloudflare credentials.
- Validation passed: 50 Node regressions, actionlint, formatting, lint, typecheck, one production build and security checks. The full dependency audit reports zero vulnerabilities.
- Two offline cases and all three existing performance scenarios consumed that build. Hash verification passed after both consumers.
- A local gate-attempt fixture accepted build attempt 1 under gate attempt 2. Wrangler dry-run used its validated assets without credentials; file hashes remained unchanged.
- The audit PR records real GitHub partial-rerun validation before release. Main branch protection requires authenticated settings and the external rule change.
- A separate historical Cloudflare Workers Builds check completed before the baseline gate. Its current configuration remains unread; the old check alone does not prove production traffic switched.
- F12 also requires confirmation that Cloudflare Builds cannot independently deploy production. These settings live outside the repository.
- Evidence: `../fix-work/logs/f12-*.log`, `../fix-work/dependency-audit-after-f12.json`, `../fix-work/logs/f12-actionlint-result.json`, `../fix-work/f12-artifact/` and `../fix-work/f12-cloudflare-builds-review.md`.


## F13 notes

- One shared fixture installs Playwright Clock before navigation. The four affected files no longer duplicate native touch pairs.
- The helper keeps real touchscreen events and advances application time by 100 ms between taps. Product timing remains 70–240 ms.
- A fixed Date anchor prevents pauseAt transport races. The helper separates preparatory input, asserts the cat count while paused, and resumes in finally.
- Removal explicitly expects zero cats. Wrong-cat feedback explicitly expects one transient cat before timers resume.
- Existing 420/450 ms waits, slider movement checks and Auto X clock controls remain intact. Redundant Clock installation was removed.
- Five regression cases cover trusted touch events, target cells, 69/70/240/241 ms boundaries, placement, removal, transient feedback and resumed timers.
- The two originally failing WebKit scenarios passed repeat3 with workers2, trace on and retries0: 6/6.
- All affected Chromium configurations passed: 89 pass, 10 expected skips. Both WebKit configurations passed: 60 pass, 6 expected skips.
- Skips retain existing engine/generator restrictions; the new timing cases also skip desktops without touch. No failing test was retried.
- Clock virtualizes Date.now and event.timeStamp. These checks verify the game contract with native input, not physical touch timing.
- The original slider-helper cause was confirmed. The original three-mistakes failure was not reproduced during diagnosis; its regression now passes.
- Logs: `../fix-work/logs/f13-native-chromium.log`, `f13-webkit-repeat.log`, `f13-chromium-scope.log`, `f13-webkit-scope.log`.

## F14 notes

- Logical analysis builds row, column and region cell lists once per call. Hint consumers do not mutate those lists; no global region-matrix cache exists.
- The public analyzer uses bitmasks while preserving ascending row/column order, first solution, solution-limit exits and exact searchNodes. Arbitrary region labels and boards larger than31 retain the Set fallback.
- The generator's private uniqueness search selects the unused region with the fewest available cells. It checks both neighboring rows and restores placement before every limit exit.
- Candidate budgets, RNG calls, difficulty floors and selection rules remain unchanged. The private first solution is consumed only when uniqueness is established.
- Complete JSON at indices24/33/43 matches the captured50eb4c5 baseline exactly, including metadata and searchNodes. Nine focused F04/F14 cases passed, including31 real adaptive variants and independent reference-search comparisons.
- Three cold production-browser samples per index used fresh contexts, empty generated caches and no active pin. Chromium158 and the same local host measured both versions.
- Index33 before:5726/5688/6009ms; after:1689/1748/1712ms. Median improved from5726ms to1712ms,3.34×.
- Index43 before:5816/5835/5835ms; after:1527/1615/2085ms. Median improved from5835ms to1615ms,3.61×.
- These values measure complete-grid DOM availability, excluding the800ms assembly animation. Input can cancel that animation. They do not measure physical-phone performance.
- `profile:check` now adds three cold samples for each index and requires every gridDomReadyMs result to stay within4000ms. Every original sample exceeds that budget; every optimized sample passes.
- The three existing rendering/interaction scenarios also passed. Renderer CPU emulation is named explicitly; Worker CPU emulation is not claimed. The seeded10×10 scenario is named `cached-10x10-renderer-6x`.
- Build, lint, typecheck and scoped formatting passed. The new counter required an explicit nullable return type; the corrected typecheck passed.
- Before/after JSON and source hashes: `../fix-work/f14/before-cold-results.json`, `after-cold-results.json`, `comparison.json`, `after-profile-results.json`, `optimized-levels.json`.
- Logs: `../fix-work/logs/f14-solver.log`, `f14-before-cold.log`, `f14-after-cold.log`, `f14-profile-check.log`, `f14-after-build.log`, `f14-lint.log`, `f14-typecheck.log`, `f14-format.log`.

## Final acceptance: ownership follow-up

- The original full local Chromium passed 400 cases with 32 expected skips. WebKit passed 175 with 12 expected skips and one F06 landscape failure.
- Bounded native-lock probes confirmed unsuccessful availability checks after release signals. Immediate retries, including a retry after native settlement, still needed the frozen 150 ms fallback in some runs.
- Play here now sends its transfer request and enters an abortable native lock queue. Initial and restored-page checks remain non-blocking ifAvailable requests.
- Every attempt has an identity and generation. Hide, cleanup and a new explicit action invalidate the previous attempt before aborting it. Late callbacks cannot activate a cancelled or hidden page.
- A real grant clears its explicit intent before announcing acquired. Only still-waiting explicit intents resend their request; owner and lease nonce deduplicate the two delivery channels.
- This announcement resolves the three-tab crossing where a request reaches the next owner before its grant. A released owner leaves no stale queued takeover.
- Tests use the real LockManager with controlled callback delivery and release completion. The late passive callback, three-tab crossing and hidden cancellation all keep Clock frozen during handoff.
- The previous published product failed the controlled late-callback regression and the three-tab queue precondition. Intermediate unsuccessful fixes and their logs remain in the evidence directory.
- F02 now verifies the original cat and destination grid explicitly. Its later debounce wait advances Clock only after the first handoff passed.
- The offline claim helper waits for either the board or Play here before deciding whether to transfer ownership.
- CI now enables failOnFlakyTests in both base configurations; WebKit inherits it. Config loading confirmed the flag while retaining retries 1 for diagnostics.
- Final targeted WebKit passed 36/36: six scenarios, both orientations, repeat3, workers2 and retries0.
- Chromium passed the full audit-fixes and session-metrics scope across three projects: 72/72, workers2 and retries0.
- A fresh production build passed the backup-veto Offline case across all five projects with repeat3: 15/15, workers1 and retries0. Dist hashes stayed identical.
- Lint, typecheck, scoped formatting, build, security checks and diff checks passed. Independent review found no blocking issue in the final tested hashes.
- The original CI Offline result had 109 passes and one retry-dependent backup-veto case. It is not recorded as a clean first-attempt run.
- Evidence: `../fix-work/ownership-diagnosis/fix-summary.md`, `fix-summary.json`, `fix-after-webkit-queued/`, `fix-after-chromium-queued/`, `fix-after-offline-queued/`, `queued-final-static/` and `final-independent-review.md`.

## Final acceptance: reload color readiness

- CI47405989167 passed all 182 WebKit and 110 Offline cases. Chromium reported 408 passes, 32 skips and one flaky color-reload case.
- `failOnFlakyTests` correctly rejected the Chromium job and production gate.
- The failing read returned an empty array immediately after reload. Its error context already showed the grid and all 25 cells, without Game paused.
- The color test now waits for the complete board after reload, then performs the same exact region/color comparison. No timeout or color assertion changed.
- All three Chromium projects passed repeat3 with workers2 and retries0: 9/9. Independent review found no weakened assertion.
- The following PR CI run will check the updated tree. Evidence: `../fix-work/colors-reload/` and `../fix-work/github-final/candidate-2/`.
