## Purpose

Reduce redundant work in the room without sacrificing motion or artwork.

## ADDED Requirements

### Requirement: Efficient reversible turns

The game SHALL preserve the exact poses of both faces and all visible tokens while avoiding unused updates.

#### Scenario: The wave crosses empty tiles

- **WHEN** empty, marked and occupied tiles turn and then reverse
- **THEN** only visible marks or cats need token movement and the original tile geometry and highlights are preserved

#### Scenario: A mark arrives late

- **WHEN** a timed Auto X is added during or after the win
- **THEN** the marker follows its tile without a stale transform

### Requirement: Full quality room rendering

The game SHALL limit idle resources and repeated animation work without reducing resolution, changing colors or dropping required effects.

#### Scenario: A jump overlaps another kitten

- **WHEN** a normal animation or fallback presents jumping and resting cats
- **THEN** the original timing, shadows, backdrop, occlusion and final poses are retained

#### Scenario: The user leaves and returns

- **WHEN** the room restarts, resizes, is suspended or advances to a new level
- **THEN** temporary resources can be reclaimed and the correct artwork remains available

#### Scenario: Existing input and recovery

- **WHEN** the player taps, swipes, undoes a move or reopens a saved game
- **THEN** the original rules, timings and saved progress remain unchanged
