# Proposal

## Why

Slow phones deliver sparse touch samples. Four straight strokes on the level 34 fixture marked six of 36 available tiles. Animating nine cats also runs 45 animations while the player draws.

## What Changes

- Preserve horizontal and vertical stroke segments with one undo entry per gesture.
- Reduce redundant feedback, cat animation and tile style work during movement.
- Preserve gesture timing, the final room, art resolution and saved games.

## Capabilities

### New Capabilities

- `mobile-board` covers gesture continuity and animation during play and room reveal.

### Modified Capabilities

None.

## Impact

Board gestures, cell feedback, room transitions and browser tests. No new dependencies, data migrations or deployment changes.
