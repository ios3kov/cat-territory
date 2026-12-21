## Purpose

Keep touch feedback responsive on older phones while preserving the puzzles, artwork and saved sessions.

## ADDED Requirements

### Requirement: Responsive touch marking

The board SHALL start visible, reversible paint or erase feedback on release without waiting 241 ms. It SHALL preserve the 70–240 ms touch pair window, swipe rules, history, saved sessions and keyboard behavior.

#### Scenario: A single tap

- **WHEN** a finger releases an eligible cell
- **THEN** the next paint shows the pending action, which settles once without replaying the mark

#### Scenario: Two taps, an interruption or a drag

- **WHEN** another touch qualifies as a double tap or the action is interrupted
- **THEN** a pending effect cannot leave a stale X, sound, vibration, extra Undo entry or speculative saved move
- **AND** a confirmed cat or a swipe keeps its own feedback

### Requirement: Efficient full-resolution rooms

The game SHALL reduce redundant painting, shadow and image allocations without changing the artwork, animation timing, fallback or final pose.

#### Scenario: Travel and arrival

- **WHEN** the room is revealed, reversed, resumed or completed
- **THEN** it retains the same tile transitions, lighting, jump order, shadow geometry and full-resolution resting frame

#### Scenario: Renderer shutdown

- **WHEN** decoding fails, the worker stalls or a room is abandoned
- **THEN** untransferred resources are released and late messages cannot corrupt the active frame

### Requirement: Faster puzzle preparation

Generation SHALL avoid redundant work while preserving deterministic levels and the unique solution guarantee.

#### Scenario: An uncached level

- **WHEN** the same seed is loaded with an empty cache
- **THEN** it produces the previous puzzle and solution with unchanged storage and difficulty rules
