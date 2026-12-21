## Purpose

Keep the reversible tile wave close to the yarn handle without deferring the player's input.

## ADDED Requirements

### Requirement: Responsive room scrubbing

The reveal SHALL avoid redundant waits while preserving the latest target, cell transforms, lighting and existing animation limits.

#### Scenario: A steady finger moves

- **WHEN** the player drags the yarn along the track
- **THEN** the handle stays responsive, the tiles match the painted pose and work cannot accumulate without bound

#### Scenario: A reversal or cancellation occurs

- **WHEN** the user reverses or abandons a reveal
- **THEN** the room returns to the requested pose without leftover frames or early cat arrivals

#### Scenario: Rendering fails

- **WHEN** a worker is unsupported, stalls or cannot return a usable image
- **THEN** the existing fallback remains available and the next level still requires a separate action

#### Scenario: A fast release

- **WHEN** only the release event reaches the completion threshold
- **THEN** the slider forwards its release position before finishing the wave
