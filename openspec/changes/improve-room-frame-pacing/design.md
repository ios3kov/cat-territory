## Context

The slider couples projected tile faces to rendered artwork. The room becomes static while cats jump. Browser timing and emulated CPU throttling cannot predict individual phone speed.

## Goals / Non-Goals

Aim for 30 fresh frames/s. Report the measured result even below target. Preserve full-resolution poses and the original timeline.

## Decisions

Compare A and B with the same fixture and input stream. Separate style recalculation, drawing and presentation. Reuse stable data and release surfaces when they become unreachable. Retain only measurable improvements or demonstrated cleanup fixes.

## Risks / Trade-offs

Changing projection can move seams. Moving paint to workers can break fallback or cancellation. Compare frames, scrubbing, reduced motion and interrupted runs. Keep cache ownership explicit.

## Migration Plan

No migration. Revert the isolated patch against a3d7eaf.
