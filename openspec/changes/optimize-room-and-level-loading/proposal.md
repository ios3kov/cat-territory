## Why

A touch waits 241 ms for recognition before a 190 ms drawing animation. The room also drops frames during swipes and cat jumps on constrained phones.

## What Changes

- Give immediate, reversible touch feedback while retaining the double tap interval.
- Reduce rendering, memory and level preparation work. Preserve full resolution, shadows, saves, puzzles and accessibility.

## Capabilities

### New Capabilities

- `mobile-responsiveness` covers touch feedback, room rendering and generation latency.

### Modified Capabilities

None.

## Impact

The changes affect the local game client, level preparation and browser tests. No data migration, release configuration changes or new dependencies.
