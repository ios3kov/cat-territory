# Design

## Context

The renderer delivers pointer events at variable intervals. The old pending slot discards turns before the next animation frame. Cats and moving tiles also compete for style updates.

## Goals / Non-Goals

Keep existing input thresholds, undo semantics, assets and save formats. Use the existing gated release workflow after verification. Keep device settings untouched.

## Decisions

- Follow one pointer. Preserve ordered samples within a frame. Only bridge hits sharing a row or column. Diagonal extrapolation can mark unintended tiles.
- Batch board updates and feedback. Keep one history snapshot. Flush trailing movement on release and discard queued samples on cancellation.
- Suspend only decorative cat motion while drawing. Preserve the current animation phase and the existing accessibility rules.
- Reduce repeated tile style mutations while preserving perspective, shadows and timing. Keep the existing room painter and fallback.
- Compare production builds on identical 10×10 boards. Separate actual canvas updates from animation callbacks. Check Chromium and WebKit interactions.
- Use the same dark green on the document and in the theme. Allow the installed app background to extend under the status bar. Keep the current safe-area padding and verify clearance for controls.

## Risks / Trade-offs

- Sparse points can hide turns. Preserve received corners and clear the path when the pointer leaves the grid.
- Variable host load distorts simulated frame rates. Compare repeated trials, record uncertainty and avoid physical device claims.
- Animation optimizations can alter appearance. Check forward and reverse states and keep only changes with credible benefits.

## Migration Plan

No data migration. Back up the previous production files and source. Verify the same build before publishing and test an existing session after the update. Restore the previous Worker version for rollback.
