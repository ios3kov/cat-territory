## Why

On a 10×10 board the tile wave still misses refreshes. Unnecessary token updates and repeated artwork preparation can compete with mobile input and cat arrivals.

## What Changes

Reduce work during tile turns, mark updates, room preparation and kitten jumps. Preserve the original art and the reversible interaction. Discard experiments that regress correctness, image fidelity or measured responsiveness.

## Capabilities

### New Capabilities

- `room-rendering-cost` limits redundant work across the room lifecycle.

## Impact

Room rendering, animation tests and profiling only. No player data, gesture timing, level data, artwork, difficulty or deployment changes.
