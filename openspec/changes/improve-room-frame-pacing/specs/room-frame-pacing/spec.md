## Purpose

Preserve the original reveal and reduce unnecessary browser work on slower phones.

## ADDED Requirements

### Requirement: Reversible room motion

The game SHALL preserve tile positions, artwork, lighting, input feedback, jump timing and final resolution while avoiding repeated work.

#### Scenario: The player reverses the slider

- **WHEN** the player moves back through a partial reveal
- **THEN** the board and room match the corresponding original pose without stale marks or moving faces

#### Scenario: The player finishes a room

- **WHEN** the cats arrive or reduced motion skips ahead
- **THEN** shadows, resting poses and the next-level action remain correct at the existing pixel density

### Requirement: Bounded temporary surfaces

The renderer SHALL retire unused full-size scratch surfaces without clearing shared artwork or the active display.

#### Scenario: A resize or fallback interrupts playback

- **WHEN** the painter is replaced or abandoned
- **THEN** its transient resources can be reclaimed and a new painter can render independently
