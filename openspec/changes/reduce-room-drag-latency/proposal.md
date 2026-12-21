## Why

Tile updates can trail a touch on slower devices. The existing benchmark also counts furnishing after the turn wave.

## What Changes

Measure actual touch delivery, visible pose cadence and handle-to-room lag. Reduce work or avoidable scheduling delay while the player is dragging.

## Capabilities

### New Capabilities

- `room-drag-latency` covers delivery of interactive room poses.
- `launcher-icons` gives saved shortcuts the current Where Cats Nap identity.
- `foreground-restore` preserves a stable view during app switching without retaining write access.

### Modified Capabilities

None.

## Impact

Room and slider scheduling and focused tests. Keep the existing release, artwork, puzzle data and single or double tap timing intact.
