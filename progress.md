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

## Living room reveal · 14 December 2026

- Started from 7e842dd. The baseline HTML, JS and CSS matched public release 6321625fbfc519af321d byte for byte.
- The winning grid owns the room canvas. Its cells, palette, cats and next-level slider remain under game control.
- The painted tray and individual objects share one drawing pass through the last frame. Shelves can carry a lamp. A table requires free cells on the rug.
- Verified 40 generated boards across six sizes. The final frame and the preceding 16 ms sample matched pixel for pixel on all 40 boards in the local canvas harness.
- Tested both wins and the slider from 35 to 36 interactively. A duplicate React key had retained the old board after sliding. The room now has a separate key.
- Type checking, lint, build, security, the layout test and 50 release tests passed. Full Playwright browser suites and physical iOS checks remain unverified.
- The standalone preview keeps saves in memory and offers an automatic playthrough with keyboard events. The production build excludes these controls. Nothing was deployed.

## Slider control · 14 December 2026

- Winning leaves the solved grid visible. The bottom handle supplies the room position in both directions. Idle frames consume no animation timer.
- Releasing below 80% returns to the solved board. Confirmed slides hold the assembled room for 950 ms before a 260 ms crossfade to the prepared next board. Reduced motion skips the bounce and crossfade.
- In the interactive preview, checked the idle solved board, a short drag, a full drag, next-level handoff and a second win. Verified identical canvas pixels on the way forward and back on levels 35 and 36.
- The legacy diagonal slide still handles missing artwork. Updated its tests and added a browser regression for manual control. Geometry, lint, typecheck, production build, security and 50 release tests passed. Full Playwright and physical iOS runs remain outstanding.

## Plush cats and individual prop animations · 14 December 2026

- Added 12 distinct plush cats with a fixed assignment per level. Their longest side is 84% of one cell.
- The room planner uses 12 coordinated furnishing sets, 32 objects and 16 separate accents.
- Pillows avoid cats. Yarn rolls, a book opens around the spine, coffee steams and candles glow.
- Slow drags scrub the scene. A fast swipe allows about 1.05 seconds for a full reveal, then holds the room.
- The preview uses the candidate name Purrnish. Its extra playback button triggers the same action as keyboard continuation.
- Checked both modes and the 35 to 36 to 37 handoff in the in-app browser. Verified 40 layouts and final frame stability.
- Typecheck, lint, build, release suite, security and the geometry test passed. Physical iPhone testing remains outstanding.

## Cat entrances · 14 December 2026

- A drag moves only the room, in either direction. Holding the handle at 100% never starts a jump. Releasing below 80% returns to the puzzle.
- A confirmed release locks the room and starts a separate 1.78 s clock. The first kitten crouches after 105 ms. Keyboard playback spends 2.2 s furnishing the room before the same confirmation.
- The 12 kittens each have separate crouch, push-off, reach, landing and resting poses. Their centers stay within 0.4 cells of their solution. A kitten on the sofa lands last when possible.
- Reduced motion shows the resting poses only after confirmation. The preview offers both the bottom handle and a one-click playback button.
- Checked the short drag, release, automatic playback and the 35 to 36 to 37 transition in the preview. The 40-level layout and pose checks, clock test, build, typecheck, lint, security checks and 50 release tests passed.

### Portrait Soft Attic update

- Keep the puzzle frame fixed throughout the reveal. Paws track discoveries and three scratch groups track mistakes.
- The yarn texture rolls with travel distance. The window reflection, edge lighting and contact shadow translate without rotation.
- Dragging scrubs only the room. Releasing at 80% or above confirms. Automatic playback takes 2200 ms to furnish the room, followed by 2440 ms of cat motion and a 950 ms hold.
- Continuous motion drives the paws, body, face and tail into five resting poses. Level 39 uses ten matching cat identities. The canvas reuses the completed room behind the cats.
- Compressed images and fonts total 319432 bytes. The production grid appeared in 4.7 s at a simulated 256 kbit/s and 84 ms from cache. Browser animation callbacks averaged about 60 fps. A physical phone still needs verification.
- Typecheck, lint, build, security checks, 50 release tests and three room tests passed. Checked reversible drawing on levels 35, 36 and 39 and verified the slider lighting and resting poses in the mobile preview.

### Single wooden edge and yarn slider

- Kept the existing field dimensions. The wood now comes from inside the painted rim and the grid has no second outline.
- Compensated for directional lighting in the yarn texture. Diffuse illumination and the contact shadow stay fixed as the fibers roll.
- The handle reveals a stationary SVG strand with one loose loop. Rewinding covers the same path. The centered prompt reads “Roll to reveal the room”.
- Checked the puzzle and room in browser previews at widths of 320, 390 and 430 CSS pixels. Build, type checking, lint and 50 release tests passed.

### Floor comparison, hints and the finished room

- Restored the original painted tiles. The standalone review adds an optional softer seam treatment for the puzzle and the completed room.
- The action row and two-step hints share one footprint. Show highlights the actual move. The compact layout fits a 320 × 521 game viewport.
- Replaced the timed advance with a persistent Next level button on the wooden track after the last landing. A retry preserves the room.
- Kept room painting on the slider's animation frame during playback. Pointer events still share a single paint per frame.
- Independent enumeration checked 733 placements, 417 exclusions and 427 corrections on levels 1–40. Type checking, lint, build, 50 release tests and 8 logic and room tests passed.
- Checked the controls at 320, 375, 390, 412 and 430 CSS pixels wide in portrait browser views. Verified manual progression from level 39 to 40. Physical iPhone testing remains open.

### Selected floor treatment

- Keep the original playable tiles. Blend in the softer seams through the existing reversible lighting wave as furniture appears.
- Removed the preview selector. Checked reverse playback on levels 35, 36 and 39 and reviewed the finished room on level 39.

### Stitch marks and Next level alignment

- The board, Auto X and hints use the same paired strokes. Checked manual marking, undo and Auto X across all ten colors.
- Kept the label on the center line of the board, aligned the arrow to the right and replaced the extra rim with one wooden face. Checked widths of 320, 390 and 430 CSS pixels and the transition to level 40.
- The standalone review compares the existing, low-relief and raised room floors after landing. The comparison remains outside the production build pending selection.

### Tile motion, yarn and taps

- The original game tiles rise and rock in a diagonal wave tied to yarn travel. The light and the marks follow the same wave. The room keeps the grid and its original colors at 90% brightness. Cats wait for release. The yarn winds into the Next level button after landing.
- The first tap queues a mark until the double-tap interval closes. A matching second press reserves the gesture until release. Double taps leave no transient mark, sound, vibration or extra history entry. A swipe still paints immediately.
- Checked single and double clicks and Undo in the standalone level 39 preview. A simulated timer check covered 66 mouse and touch combinations. Checked reverse rendering on levels 35, 36 and 39. Typecheck, lint, production build, 50 release tests and 4 room logic tests passed. Physical iOS touch and frame rate remain unverified.

### Rolling puzzle faces

- The winning cells now turn onto an adjacent wooden face in their own color. The original head ducks behind the rim and crosses turn with the old face. Nothing fades the live token. Reverse travel restores the puzzle.
- Furnishings rise from their own footprints as the turn passes. The rug opens before the table appears. Fast forward gestures keep intermediate poses and the arrival clock waits for the last step.
- The level 39 preview recorded 100 seated tiles and zero translucent heads across 157 samples from two runs. Local timing varied, with 83 and 85 frames over roughly 2.2 seconds. This was a desktop preview, not an iPhone measurement.
- Build, type checks, lint, 50 release tests, 5 room tests and the timer checks for double taps passed. Forward and reverse canvas frames matched on levels 35, 36 and 39.

### Rolling out a puzzle and leaving the room

- The first field rolls down after two preparation frames. A tap finishes the entrance immediately. The wood frame stays fixed.
- The room painter caches the region colors, bevels and opaque marks. Only the moving band needs perspective drawing. Dragging back restores the board. The lock still starts the cats.
- Next level releases the prepared 680 ms roll after the last landing. The same keyed field becomes interactive at the end. The level name and paw count change during the handoff. Reduced motion bypasses the roll.
- On the portrait desktop preview, the old level 39 reveal delivered 62 animation callbacks in 2217 ms. The final two consecutive reveals delivered 259 in 4333 ms. The 39 to 40 and 40 to 41 handoffs delivered 85 callbacks in 1435 ms together, with a 33 ms maximum interval. Initial preparation took up to 200 ms in the last two runs. These are frame clock samples on desktop. Physical iPhone measurements are pending.
- Production build, lint, type checks, formatting, 50 release tests, five room tests and 66 double tap sequences passed. The canvas including the moving marks was pixel-identical on reverse travel on levels 35, 36 and 39.

### Furnishing rooms around the puzzle

- The planner clusters seating and tabletops around rugs and pairs related activities. It keeps solved cat positions free of hard furniture and props. In level 39 the room now covers 79 of 100 cells including the rug, up from 42.
- Added eight pieces to the existing atlas. The piano, painting and record player have separate reveal details. The standalone preview offers eight room presets and replay without changing the player's saved level.
- The yarn now travels through a fixed rectangular crop with opposing translations. At 390 × 844 two desktop runs delivered 130 callbacks in 2166 ms and 129 in 2149 ms. The longest interval was 18 ms. A physical iPhone still needs timing checks.
- Verified all eight presets in the preview. Checked 40 levels, 3300 extra layouts, 66 tap sequences and reversible progress on levels 35, 36 and 39. Five room tests, 50 release tests, build, type checks, lint and formatting passed.

### Keeping a fixed perspective

- Removed quarter turns, mirrored furniture and animated tilting. Furniture rises and lands in its original orientation. Shadows track height.
- Rooms have one seating area with one activity and at most one companion piece. The preview for level 39 uses six pieces and covers 54 cells including the rug, down from 79.
- Checked eight gallery layouts and replayed level 39 in the browser. All 40 furnishing types and 16 details remain available across the first 40 puzzles. Tests passed for those puzzles, 3300 additional placements, three reversible reveals, five room tests, 50 release tests, build, type check and lint.

### Single-cell room details

- After the regular layout, choose up to two single-cell props from the existing artwork. Each requires a clear 2 by 3 or 3 by 2 area. Keep a full tile between each prop and the next cat in its row or column, and keep new props at least four cells apart.
- Level 37 adds a knitted stool and a succulent. The single-file preview grew by 2190 bytes without another image request.
- Compared 40 levels and 3300 synthetic placements with version 11. Every original piece and cat trajectory matched. Compared forward and reverse frames for all eight preview rooms. Five room tests, 50 release tests, type check, lint, formatting and the build passed.
- Replayed the reveal in the portrait preview. Nine cats landed and Next level appeared. Browser logs contained one observer warning on reload. The standalone HTML contains no MutationObserver call.

### Room placement and profiling · 2026-12-14

- Compact cabinets reserve 2×1. Level 38 places the records beside the turntable. Level 26 keeps a listening chair. Tests use the actual proportional artwork size.
- The completed drag now accepts the dragging phase after capture ends. Verified short, full and above-threshold gestures in the portrait browser, including the transition from 38 to 39.
- Reuse bounded textures and fur paths. Prime the next board before the jumps. Keep the fallback for missing room art. Direct gallery links skip opening delays.
- Validated 18 offline entries, 50 release tests, six logic tests, 3,340 layouts, 66 double taps and eight reversible room renders. See docs/room-audit.md for timings and limits.

### Room floor, progress, help and sound · 2026-12-15

- Preserve the board and marks through a reversible drag. The room reveals its furniture over those tiles. Cat artwork and placement changes stay outside this update.
- Show rank and distance to the next rank, a single attainable goal, records and six medals. Hide unused statistics for a new player. Merge the House Cat milestone with the rank caption. The first 10×10 puzzle is level 34. Use the lower time from old and new record fields.
- Show four illustrated rules using game artwork. Keep extra rules and keyboard instructions expandable. Retry blocked audio during a gesture and emit only the latest valid sound after interruptions.
- Reviewed the pending changes at 8658f14 with separate read-only progress and audio reviews. Reproduced the competing 20s and 35s records, then verified 20s survives. Checked the dialog states in local browser fixtures at 320, 390, 430 and 568 CSS pixels. Type check, format check, lint, build, 50 release tests, offline asset boundary and simulated audio recovery passed.
- Local macOS browser processes could not launch under Playwright. Use the PR workflow for full Chromium, WebKit, offline, audit and performance results. Physical iPhone audio remains unverified. Ship all four changes together after verification.
- In run 49484503175 Chromium, offline, static, audit and performance passed. All four small-phone WebKit followthrough cases stalled. The retry trace showed the 90% release reaching only 55% after eight seconds. Bound the remaining roll to 750 ms after confirmation, including late artwork. Keep the existing drag, reversal, 30–120 fps motion and interaction deadlines. Added a regression for slow frames and idle time.
- All four WebKit followthrough cases passed on c49714f. A first-frame Escape left help open in Chromium. Focus the close button before paint and restore the opener from App even on cancelled downloads. Checked both dialogs and a 15-second delay locally. Added focus tests. A keyboard reveal also stalled once under the double-tap clock in WebKit. Exercise that path with actual keyboard input and native frames, keeping the same timing assertions.

### Tile lighting, green sofas and cat expressions · 2026-12-15

- The two tile faces now share a moving ridge. Project the grain, shade the approaching face and cast a shadow while rolling in either direction. Restore the original cell styles outside the wave.
- Fit spruce and moss to four by two cells. Extend only the upholstery. Preserve the armrests, centre seam, buttons and blanket. Limit the bounce at the edge of the tray. In the sampled 295 frames, clipping fell from 83 frames to zero.
- Rebuilt the 2048 × 2392 atlas from 48 original PNG regions and eight original-resolution sprites. Restored 1402 × 584 portraits, the header kitten, grain, tray and yarn. Artwork adds 885,983 bytes overall. Sample the room at up to 3× density with a 1280 px limit.
- All ten puzzle portraits blink or briefly open smiling eyes. The muzzle leads each head turn. Keep expressions out of victory and reduced-motion states.
- Type checking, lint, formatting, build, offline asset check, 50 release tests and 11 isolated room and sofa tests passed. Played level 1 locally through room completion. Inspected 50 portrait poses, scrubbed 6×6 and 10×10 grids, and checked levels 3, 5, 29 and 36. Full Playwright browser suites and physical iPhone testing remain outstanding. Local changes only.

### PR 47 · Cat motion verification · 2026-12-15

- Reproduced the failing check from GitHub run 49521873591 on 20c31cd in all three Chromium profiles. For the orange cat, the left edge moved 4.2% of the head width on desktop while the muzzle centre moved 7.7% and the eye midpoint moved 10.0%. Perspective and rotation change the bounding box width.
- Measure the centre against a front-facing head, keep the 5% threshold and require the muzzle's own transform to change. Preserve all blink, turn, suspension and reduced-motion assertions. No gameplay or artwork change.
- On macOS, 16:47 UTC, the patched test suite passed all 9 Chromium and 6 WebKit cat-motion cases plus both WebKit victory slider cases with retries disabled. Formatting, type checks, lint, 50 release tests and build passed. GitHub still needs to run the full suite, including performance after the earlier package mirror HTTP 403.

### Restore rooms and stabilize mobile controls · 2026-12-15

- Save the win with the pinned puzzle, cat order and result. Reload restores the completed room until Next level. Resuming an active puzzle skips the opening animation.
- Pad shadow masks before WebKit applies blur. Extend the header glow to the viewport edge. Keep Auto X stationary during a press.
- Reuse the window lighting and settled background. Keep artwork and animation at full resolution. Memoize board cells during marking.
- With Chromium at 6× CPU slowdown and a 1050 px canvas, median drag frame rate rose from 10.6 to 15 fps across five runs per build on levels 14 and 34. Frame stalls remain. No physical phone test.
- Ten checks passed across five browser profiles for Auto X and Rainy Garden. Verified six mid-game reloads in WebKit and Chromium. Lint, types, formatting, build and 50 release tests passed. Local changes only.

### Gameplay profiling · 2026-12-15

- Added `npm run profile:gameplay` for levels 14 and 34. It checks four swipes, then measures the slider and cat animation on a 1050 px canvas with 6× renderer CPU slowdown. Run with `-- --check` to enforce the existing load and input budgets.
- Scoped room CSS to direct children and reused the finished vector stitches. With 36 crosses on level 34, the board dropped from 488 elements to 200. In the last paired run, swipe tasks fell from 2850 to 2070 ms and style time from 1349 to 590 ms.
- Draw moving cats through one working canvas. Copy resting cats into the backdrop in order. Retire the working surface at each final pose to keep WebKit reloads consistent. All 38 Chromium reference frames matched pixel for pixel. WebKit and Chromium passed the finished-room reload check.
- Type checks, formatting, lint, build, offline asset boundary, 50 release checks and the Chromium touch drag passed. Both mobile profile budgets passed. The desktop cold sound path still varies. The latest desktop check reached 430 ms for a task and 440 ms for input against 250 and 300 ms. Keep both limits. Physical old phones and full release CI remain unverified. Local only.

### Cold input and room animation · 2026-12-15

- Preload a local 46-byte silent WAV when sound is enabled. Keep playback and AudioContext creation behind the first gesture. Chromium spent 2–31 ms preparing audio on the first press across three clean preview runs.
- Draw native-resolution room frames in a worker. Keep only the latest pending position and show each frame with its tile and slider updates. Resume local drawing if the worker stalls or cannot start. Track fresh room frames separately from animation callbacks.
- On level 34, two paired runs averaged 16.5 then 22.8 slider callbacks per second. Fresh cat frames averaged 15.6 then 16.3 per second. Chromium slowed the renderer 6×, while workers ran at host speed. Real older phones remain untested.
- Passed type checks, lint, formatting, production build, 50 release checks, offline asset checks and performance checks with the existing limits. Tested audio, room restoration, worker fallback and offline reload in Chromium and WebKit. Checked touch gestures in Chromium. Full CI remains pending. Local only.

### Portrait play · 2026-12-15

- Kept the portrait manifest and removed the split board layout. Rotating a phone in a browser now shows a short prompt while keeping the game mounted. Large screens retain the portrait column.
- Removed the duplicate landscape projects in Chromium, WebKit and offline suites. Replaced the side-by-side acceptance test with a phone rotation check in both engines. It verifies the original board, the player's mark, usable buttons and Undo on return.
- The new test passed on mobile Chromium and WebKit. Formatting, lint, types, 50 release tests, the build and asset checks passed.

### Reduced-motion score · 2026-12-15

- Reproduced the missing result in 7 of 8 Chromium runs with a frozen test clock. The win could be recorded before the next effect scheduled the zero-delay timer.
- Show the reduced-motion score in the winning render and play the win sound once. Animated play retains the 700 ms announcement. The test now requires the result without advancing the test clock.
- All 8 Chromium reruns and 6 WebKit checks passed, including animated and reduced-motion achievement feedback. Types, lint, formatting, build and asset checks passed.

### Slow drawing and reload comparison · 2026-12-15

- A stalled main thread could leave the room behind a stationary handle for many seconds. Measure time since the last movement, preserve the first 120 ms and catch up to the current position. The cat clock still requires release.
- Composite the finished canvas on the same solid surface before both PNG captures. This avoids comparing a round-tripped translucent image against a raw canvas. Retain the full resolution check and both colour limits.
- Mobile WebKit passed Rainy Garden restoration and both fallback modes locally. Added deterministic stalled-frame coverage. Build, lint, types, format and asset checks passed.

### Two-tab update check · 2026-12-15

- The release marker can precede the ownership decision. Wait for the grid or the transfer button before checking whether this tab needs to acquire the game. Keep the saved mark, single active board and offline reload assertions.
- The two-tab update passed three consecutive times on each desktop Chromium, mobile Chromium and mobile WebKit profile. Production files are unchanged by this test fix.

### Mobile strokes and room turns · 2026-12-21

OpenSpec change `improve-mobile-gameplay` on `perf/mobile-swipes-and-animation`, based on `3da1ae8`. No deployment or save migration.

- Keep each received sample and fill gaps along rows and columns. Stop interpolation at the board edge.
- Batch feedback per update. Ignore other fingers and restore the full undo history on cancellation or lost capture.
- Pause idle motion only while drawing. Reuse unchanged poses and combine both tile transforms with the original lighting.
- Nine regression cases in `e2e/board-strokes.spec.ts` exercise sparse input, undo, interruptions, multi-touch and animation policy.

#### Local measurements

Mac arm64, Chromium 153.0.8010.12, 390 × 844 CSS pixels at 3× density. The renderer ran at 6× slowdown. Workers ran at host speed. A local Playwright probe used clean contexts, muted sound and level 34 with nine cats. The input probe sent alternating 280 and 550 ms horizontal touch strokes through Chromium's debugging protocol. Room measurements started from a separate identical board with 36 marks and 48 drag steps.

Two trials per build in original, candidate, candidate, original order. The original entry was `index-BQCXhJ0U.js`. The candidate entry was `index-SqV0lh58.js`.

| Measure | Original | Candidate |
| --- | ---: | ---: |
| Marks in the first four rows, out of 36 | 25, 27 | 36, 36 |
| Mean main thread task time across four strokes | 1483 ms | 1254 ms |
| Mean style calculation time during those strokes | 357.5 ms | 289 ms |
| Mean fresh canvas updates per second during drag | 9.1 | 8.9 |
| Mean drag task time | 1522 ms | 1667.5 ms |
| Mean fresh canvas updates per second during jumps | 17.0 | 15.6 |

Sparse synthetic strokes with no intermediate cells improved from 6 to 36 marks in Chromium and WebKit. Treat the touch timings separately. The sample shows no slider speedup. Frame intervals depend on host load. Physical phone performance remains unverified.

At progress 0, 0.1, 0.33, 0.5, 0.7, 1, 0.33 and 0, all 16 board comparisons matched pixel for pixel. Both browsers used 1050 px boards with unrelated animations disabled. The tests also compared transforms, shadows and backgrounds. Style assignments fell from 1044 to 696 per sequence. Reverse travel restored the original board.

A separate Chromium test isolated style and layout from painting. It ran 294 updates per build per pass at host speed. It forced layout after each update and alternated the two versions twice. Style recalculation took 784 and 700 ms originally, then 688 and 661 ms with the new tile transforms. Reducing those costs did not demonstrate faster end-to-end room playback.

#### Verification

- Production build, TypeScript, lint, formatting, 50 release tests and strict OpenSpec validation passed.
- 109 targeted browser checks passed. They covered strokes, tap boundaries, haptics, cat motion, room rendering, Auto X, history and saved sessions.
- Chromium exercised touch dragging via CDP. WebKit 26.6 skipped that Chromium-only case and exercised pointer cancellation, lost capture and slider recovery.
- Full CI and physical hardware remain unverified. Revert the local branch commit to undo all application changes.

### Phone status area and release preparation

The original root background computed to #f2efe9. Its specificity overrode the green html rule. Use the existing --bg and allow content behind the standalone iPhone status bar. Keep the current control insets.

- The new test reproduced the light root and default status bar before the change. It passed on Chromium, mobile Chromium and WebKit after the fix, including simulated 59 px top and 34 px bottom insets. Browser emulation does not draw the native status bar.
- The release audit required the transitive development dependency semver 6.3.2. Both audits passed, and a clean build with the patch produced identical game files before the status area change.
- Verified the rollback archive against all 22 public files of the previous release. Keep the release workflow and storage format unchanged.

## Mobile feedback and preparation, 21 December 2026

Baseline e1f5969. No save format, asset, resolution, dependency or deployment changes.

- A touch now starts a reversible preview on release. Only confirmation can save a mark or trigger sound and vibration.
- A second contact can reserve a cat without an extra history entry. Touch timing remains 70–240 ms.
- In headless Chromium, median time from release to first visible feedback fell from 350 to 31 ms.
- Each build received 16 taps on level 34 at 390×844, DPR 3 and 6× renderer throttling. Worker speed was unchanged.
- Cold generation of levels 34, 44 and 65 took 15.12 s before and 5.95 s after in Node 24. Each level ran once per version.
- The comparison matched 60 puzzles and 384 analyses. Generation still checks the final board for uniqueness.
- In the 1050 px room fixture the main-thread painter created 30 intermediate canvases on setup, down from 38.
- Initial surface area fell from 1,353,836 to 203,888 pixels. Lighting is allocated later. This does not measure peak memory.
- All 22 reference frames matched in Chromium. WebKit channel differences reached 2/255, also seen comparing the baseline with itself.
- Throttled drag updates averaged 9.7 then 9.3 frames/s and jumps averaged 16.8 then 17.6. Drag p95 stayed at 175 ms.
- This is inconclusive for smoothness. Sustained 30 fps and physical phone performance remain unverified.
- Verified mobile touch timing, strokes, erasing, Undo, save boundaries, solver equivalence, fallback, build checks and production profiling.
- Restore the preceding release or revert this change to roll back. Player data needs no conversion.

## Room reveal and frame pacing, 21 December 2026

Compared the new room renderer to a3d7eaf. Touch handling, puzzle generation, storage, artwork, resolution and deployment settings stay unchanged.

- Hold cell size containment steady while the room is present. Compute the rear face transform without nested CSS calculations.
- A finished intermediate cat image can wait for the next animation tick. This prevents two early replies replacing each other between refreshes.
- Only one image can wait. Slider updates, late images and the final pose still present immediately.
- The trade-off is up to one refresh of delay on early jump poses. The animation clock remains unchanged.
- Release local sunlight, backdrop and kitten scratch surfaces on reset or disposal. Keep shared textures intact.
- Direct rendering of a restored room changed WebKit colors. Retain the original compositing path.

### Measurements

Headless Chromium on macOS, 390×844 at DPR 3, 1050 px field, level 34 with 36 marks and nine cats before victory.
The renderer used 6× CPU throttling. The worker had no separate throttle. Each drag used 72 touch samples over 1.8 seconds.
The test interleaved four trials per build in ABBABAAB order. It counted distinct room paints between animation callbacks.

| Mean measurement | a3d7eaf | Candidate |
| --- | ---: | ---: |
| Fresh drag frames/s | 9.8 | 11.1 |
| Fresh jump frames/s | 16.5 | 21.6 |
| Jump callbacks with a new image | 71.4% | 94.0% |
| Jump frame interval p95, ms | 87.5 | 70.9 |
| Drag style recalculation, ms | 406.5 | 352.5 |
| Drag layout, ms | 71.5 | 49.8 |

These are browser samples. The test did not establish sustained 30 fps or physical phone performance.
The 30-frame comparison matched in Chromium and stayed within one channel unit in WebKit.
The memory test checks release of scratch surfaces. It does not measure device RAM.

Targeted regression runs passed 50 mobile Chromium and 37 WebKit cases. WebKit skipped the Chromium-only touch injection.
All 100 tile boxes and computed transforms matched at five positions, including reverse travel, in both browser engines.

## 2026-12-21 – Resume, launcher icons and drag reliability

- On a normal suspension the game saves, unmounts and releases the lock. Only a real conflict shows the tab transfer prompt.
- A finished room supplies a temporary inert copy of its view, including its canvas pixels. It never writes game state.
- On return the game reads storage under a new lock. A mismatched room, lock error or takeover discards the copy. A two-second bound protects against failed artwork.
- The launcher uses opaque Where Cats Nap PNGs. A separate centered variant protects the face during Android masking. Start URL, scope and storage keys are unchanged.
- A fast release uses its final coordinates. When a reversal returns to the visible pose, discard the outdated worker result. A new buffer still draws a repeated time.

### Measurements and checks

Two alternating runs, eight drags per build, compared early worker dispatch to e06bca1. The probe sampled handle and room progress with a 6× Chromium renderer slowdown. Mean time from delivered moves to the corresponding visible thresholds increased from 135 to 156 ms. Median time fell from 137 to 121 ms. The candidate did not consistently help, so the earlier dispatch was removed. Normal input stays on the animation frame clock.

Level 66 Amber Passage ran through three background cycles in each browser engine at 430×932, DPR 3. The restored board matched in Chromium and stayed within two channel units in WebKit. A second tab then advanced to 67 and the first tab picked up 67 after transfer. These were automated browser tests without a physical device.

The 100 tile boxes and transforms matched at five poses in both engines. Six launcher and offline scenarios passed. Sixteen frame lifecycle probes covered recoveries and a reversal followed by the same target.

The initial mobile run passed 79 tests. WebKit passed 65, skipped a Chromium-specific case and missed a mock clock deadline before input. An isolated WebKit run passed all 17 selected checks, including that case, after reverting early dispatch. Three focused Chromium cases passed on the final build.

## 2026-12-22 – Room rendering cost

### Scope

- Kept the existing canvas density, artwork, lighting, gesture timing, level data, save format and completion clock.
- Skip tiles outside the moving wave and token transforms on blank cells. Refresh late Auto X at the current fold. Skip unchanged glints.
- A transferred furniture bitmap is released after the confirmed jump clock crosses the first peek. Rewinds after this point use the original local images. Deep scrubbing and resume release temporary canvases.
- All tails have settled by 4598 ms. Reuse the final image for the remaining 42 ms, keeping the completion event at 4640 ms. A simulated 60 Hz schedule removes three identical draws. Partial redraw was excluded because each worker transfer clears its canvas.

### Comparisons to a103b8d

Used level 34, 100 tiles, 36 stitches and 10 cats. Sent 72 moves in 1.8 seconds in mobile Chromium with a 390 × 844 viewport, DPR 3, 1050 px field and 6× renderer throttling. The worker ran at host speed. The final comparison alternated builds BAABABBAABBA. Each mean covers six runs per build.

| Measurement | Reference | Candidate |
| --- | ---: | ---: |
| Visible drag frames/s | 10.28 | 12.37 |
| Mean delay to matching visible slider thresholds, ms | 138.62 | 112.63 |
| Mean within-run p95 drag frame gap, ms | 211.13 | 136.13 |
| Drag task time, ms | 854.83 | 869.33 |
| Visible jump frames/s | 20.87 | 21.25 |
| Jump p95 frame gap, ms | 69.48 | 72.25 |

Drag responsiveness improved in this setup. Jump throughput varied, with no clear speedup. No real phone was profiled. A deterministic 72-step sweep reduced style writes from 6733 to 5926, including token updates from 1068 to 461. Visible properties matched for 44,900 cell states, including late marks and reversals.

### Checks

The 100 tile boxes and transforms matched at five positions in both engines. Composited room comparisons at 30 times matched the reference compared to itself. Worker comparisons at 24 poses matched in Chromium. WebKit varied by less than three visible channel units even on the reference. Compare premultiplied pixels over opaque backgrounds because transparent channel values can vary widely.

Chromium and WebKit resumed levels 65 and 66 three times each, released every preview, preserved the save, and reacquired the next level after a second tab advanced. Nine offline, update and icon checks passed. Eighteen lifecycle probes covered worker failures, transfer cleanup and replay.

One Chromium reload comparison on Rainy Garden initially showed a peak channel difference of 67. The previous release reproduced the same result under load. The candidate production build passed three consecutive isolated comparisons without changing thresholds. The focused development-server rerun also passed all six checks across three reload and three surface-lifetime runs.
