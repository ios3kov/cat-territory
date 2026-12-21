## Context

The touch recognizer waits for a second contact. A delayed animation adds to the perceived lag. Rendering involves tile styles, worker frames, intermediate textures and a local fallback.

## Goals / Non-Goals

Target next-frame feedback and 30 fresh room frames per second where feasible. Preserve tap thresholds, layout, puzzle identity, presentation and accessibility. Avoid new device classes or user settings.

## Decisions

Keep a transient touch effect separate from committed board state. Cancel it on any gesture change. Reuse immutable artwork, release abandoned resources and verify real output against the previous build. Limit a uniqueness search only where an incremental change proves equivalence.

## Risks / Trade-offs

A premature mark can flash during a double tap. Use progressive feedback and keep side effects deferred. Measure software throttling separately from physical phone results. Reject visual regressions or unchecked puzzle changes.

## Migration Plan

No migration. Work in a separate branch off e1f5969. Revert the changes independently of stored sessions.
