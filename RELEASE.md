# CAT TERRITORY — Release notes

## Unreleased — 2026-12-04 audit fixes

- Preserve valid board state during mistake feedback. Coordinate writable game ownership between tabs.
- Pin the active puzzle and preserve legacy sessions during recovery. Keep adaptive changes separate from interrupted games.
- Correct adaptive difficulty direction. Persist Undo counts and read fresh elapsed time when saving or completing.
- Coordinate update readiness across clients. Keep previous caches until the new release is acknowledged.
- Include hosting policy in release identity. Validate cached puzzle metadata and cache exact manifest icon URLs.
- Update vulnerable development dependencies. Audit the entire dependency tree in CI.
- Build once, test the immutable artifact, verify its provenance and deploy without rebuilding.
- Stabilize native-touch regression timing while preserving the game's gesture thresholds.
- Reduce cold generation work without changing puzzle output or difficulty. Add a separate 4,000 ms cold-grid check.

These changes remain on the audit feature branch. Production deployment and branch-protection activation are separate release steps.

## Historical release — 1.1.7

Migration release: GitHub becomes the source of truth for Cloudflare Pages deployment. Baseline behavior comes from stable AppDeploy 1.1.6.

### Changes
- Win dialog is intentionally simpler: result summary plus one consistent `Next level` action. Size/rank transition plaques and dynamic `Start N×N` labels are removed.
- Territory colors are assigned per puzzle from the territory adjacency graph. A deterministic DSATUR-style pass maximizes perceptual distance from already colored neighboring territories while preserving the established pastel palette.
- Cat progress paws use the same per-level color assignment as the board.
- Keyboard roving focus starts on an enabled cell and skips native-disabled starter cats in directional navigation.
- PWA cache version bumped to 1.1.7.

### Preserved behavior
Core puzzle rules, Smart Auto-X wave/one-step Undo, three-mistake restart, Hint logic, Endless generation, scoring, achievements and persistence remain unchanged from 1.1.6.

### Verification target
The merge gate is the full CI pipeline: formatting, lint, TypeScript, production build, dependency audit, security-policy validation, Chromium E2E, WebKit/iPhone interaction tests, offline/update lifecycle tests and performance budgets.

Cloudflare Pages build command: `npm run build`; output directory: `dist`.

