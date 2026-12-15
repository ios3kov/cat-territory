# CAT TERRITORY

Mobile-first endless logic puzzle built with React, TypeScript and Vite.

## Architecture

- `useGameController.ts` owns game/session state and progression.
- `GameOwnership.tsx` grants one tab exclusive ownership before mounting the game. Other tabs can request a saved handoff.
- `puzzleIdentity.ts` pins the complete active puzzle, so adaptive changes cannot replace an interrupted board.
- `useBoardGestures.ts` owns pointer, swipe and double-tap interaction.
- `logicalEngine.ts` and `puzzleEngine.ts` provide deterministic puzzle logic.
- `levelWorker.ts` generates puzzles off the main thread.
- `room/roomWorker.ts` draws the room and kittens at full resolution. `room/frames.ts` retains only the latest pending pose and falls back to the same renderer locally if background drawing fails.
- `GameBoard.tsx` renders the accessible grid and visual feedback.
- `serviceWorker.js` and `serviceWorkerUpdates.ts` coordinate offline caching and update readiness across every open client.
- Local persistence restores the pinned puzzle, board, Undo history and Undo count. Saves read the current game clock.
- Legacy recovery preserves the original session before migration. A save without matching puzzle geometry cannot guarantee exact recovery.

## Development

```sh
npm ci
npm run dev
```

## Production verification

The release gate is intentionally stricter than a local build:

```sh
npm run format:check
npm run lint
npm run typecheck
npm run test:release
npm run build
npm run security:check
npx playwright install --with-deps chromium webkit
npm run test:e2e
npm run test:feedback:webkit
npm run test:offline
npm run profile:check
npm run profile:gameplay
npm run audit:prod
npm run audit:all
```

Playwright runs the full suites on desktop and portrait mobile profiles. A rotation test verifies that phones return to the same board after the portrait prompt in Chromium and WebKit. Native touch regressions control application time without changing gesture thresholds.

Performance checks distinguish renderer CPU throttling from Worker generation. These browser profiles do not replace physical-device testing.

`profile:gameplay` also measures swiping, revealing furniture and cat arrivals on levels 14 and 34. It uses a 390 × 844 viewport at 3× density, 6× renderer CPU slowdown and muted audio. Workers run at host speed. Compare several runs on the same machine. `drag` and `cats` report browser callbacks. `catPaints` only counts intervals between callbacks with a new canvas frame during the jumps. None measures physical display refreshes.

Cold 10×10 checks use three fresh browser contexts per level, without cached puzzles or active pins. Each complete grid must enter the DOM within 4,000 ms. This measures generation and mounting; the subsequent assembly animation is excluded.

`test:release` validates artifact integrity, workflow provenance, rejected payloads and partial-rerun selection. CI keeps the required aggregate check named `production gate`.

## Deployment

Production uses the existing Cloudflare Worker configured in `wrangler.jsonc`.

The `verify` workflow builds once. Offline and performance checks download that exact artifact and verify its files after testing.

The `production gate` accepts matching successful results and seals a release bundle for its workflow attempt.

After a successful `main` push, `deploy-production` resolves that bundle and validates its provenance, manifest and file hashes. Locked Wrangler publishes the verified assets without rebuilding them.

Pull requests run verification without deploying. Repository protection must require `production gate` before merging into `main`.

Confirm that Cloudflare Workers Builds cannot independently deploy production. Its [build settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) live outside this repository.

The app checks for updates on cold start and after a foreground return when the six-hour check interval has elapsed.

An update waits for every client to become ready and flush its session. Active gestures, text composition and failed saves delay activation. Old caches remain until every client confirms the new release.

Legacy clients without the readiness protocol must close before the update can activate.
