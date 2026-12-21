## Context

The previous change improved automatic jumps. During a drag, touch delivery, browser refresh and the drawing worker have separate clocks.

## Goals / Non-Goals

Reduce the lag behind the player without increasing visual stutter. Target 30 fresh frames/s where possible. Preserve exact geometry and resolution.

## Decisions

Compare to e06bca1 with identical input traces and record delivered moves separately. Keep a bounded queue. Avoid painting complex scenes inside pointer handlers.

## Risks / Trade-offs

Early work could consume time needed by the next touch. Measure steady movement and verify abrupt reversal, cancellation, fallback and release. Discard regressing experiments.

## Migration Plan

Revert this follow-up independently on the existing development branch. No migration or hosting changes.

A successful release must forward its final position before the animation takes over, even if the last move was coalesced. Keep the existing completion threshold.

Use distinct PNG URLs for iOS, browser tabs, Android and adaptive masks. Keep the existing start URL, scope, game storage and theme. Verify saved artwork is available offline.

A phone recording showed a misleading tab conflict and a brief return to the puzzle underneath a completed room. Ordinary suspension must still flush and unmount the controller before releasing the lock. Use an inert, short-lived visual copy while waiting for the real game to be ready. Discard it on conflicts or failure, and bound its lifetime after resume.
