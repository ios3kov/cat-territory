## Context

Use a103b8d as the reference, including foreground restoration, the existing 2D painter and fallback. The previous attempt at sending work before the frame clock regressed the mean delay.

## Goals / Non-Goals

Target smoother motion at existing resolution. Do not change canvas density, frame duration, shadow fidelity or the tap window to obtain faster numbers.

## Decisions

Measure actual token writes and test mark changes after a win. Avoid unnecessary work for settled tiles. Inspect the lifetime of decoded textures, canvas layers and worker inputs. Test jump optimizations against original poses, including overlaps and final landings. Only adopt changes supported by measurements.

## Risks / Trade-offs

A late Auto X can add an element during movement. New canvases and transferred buffers do not retain pixels. Reverse travel, retries, reduced motion and resize must stay correct. Compare deterministic frames in both browser engines and profile a throttled Chromium renderer separately.

## Migration Plan

A separate branch and a verified source and production snapshot allow rollback. No data migration.
