# Spec Delta

## Purpose

Players can draw reliably on touchscreens even when the browser skips movement samples or delays painting.

## ADDED Requirements

### Requirement: Continuous strokes

The board SHALL mark or erase eligible tiles along consecutive horizontal and vertical segments of one gesture. It SHALL preserve turns, ignore additional fingers and skip cats and protected tiles.

#### Scenario: Fast strokes on a full-size board

- **GIVEN** level 34 with nine cats and no marks
- **WHEN** a player crosses each of the first four rows with only endpoint samples
- **THEN** all 36 available tiles receive marks and all nine cats remain

#### Scenario: Turning within a frame

- **WHEN** a player changes direction before the next paint
- **THEN** the board follows both segments in order and changes each tile at most once

#### Scenario: Leaving the board or skipping diagonally

- **WHEN** samples leave the board or jump between different rows and columns
- **THEN** the board infers no intervening tiles across the gap

### Requirement: Reversible gestures

A completed stroke SHALL use one undo entry. Cancellation SHALL restore the previous board and undo history. The game SHALL retain existing single and double tap timing.

#### Scenario: Undo an erase stroke

- **WHEN** the player erases a row and selects Undo
- **THEN** the board restores the whole row together

#### Scenario: Interrupted gesture

- **WHEN** the browser cancels a stroke with a full history
- **THEN** the board restores the initial state and retains all 40 prior entries

### Requirement: Animation continuity

The game SHALL preserve art resolution, lighting, reversible tile turns and reduced motion. Idle cat movements may pause during drawing and SHALL respect existing pause conditions afterward.

#### Scenario: Finishing a stroke

- **WHEN** a stroke ends or gets cancelled on an active visible board
- **THEN** eligible idle animations resume without restarting the puzzle

#### Scenario: Reversing the yarn slider

- **WHEN** a player reverses the slider and returns to the start
- **THEN** the original board returns without leftover tile transforms

#### Scenario: Room quality

- **WHEN** the player completes a 350 CSS pixel board at pixel density three
- **THEN** the room keeps its 1050 pixel canvas with the original lighting and cat placement

### Requirement: Phone status area

The installed game SHALL extend its dark green background behind the iPhone status bar and keep controls outside the system insets.

#### Scenario: Standalone portrait launch

- **WHEN** a player launches the installed game on an iPhone in portrait
- **THEN** the document background matches the theme and the status bar permits the background to extend underneath
- **AND** the header actions and game controls stay inside the safe area
