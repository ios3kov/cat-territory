# Proposal

## Why

Slow phones deliver sparse touch samples. Four straight strokes on the level 34 fixture marked six of 36 available tiles. Animating nine cats also runs 45 animations while the player draws.

## What Changes

- Preserve horizontal and vertical stroke segments with one undo entry per gesture.
- Reduce redundant feedback, cat animation and tile style work during movement.
- Preserve gesture timing, the final room, art resolution and saved games.
- Extend the game background under the iPhone status bar and protect the controls with the existing safe area.

## Capabilities

### New Capabilities

- `mobile-board` covers gesture continuity and animation during play and room reveal.

### Modified Capabilities

None.

## Impact

Page metadata, root background, board gestures, cell feedback, room transitions and browser tests. Keep the existing save format and deployment workflow. Apply the semver 6 development patch required by the dependency audit.
