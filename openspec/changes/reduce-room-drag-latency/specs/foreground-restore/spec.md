## Purpose

Preserve continuity when a player switches away from a finished room and comes back.

## ADDED Requirements

### Requirement: Honest foreground state

The game SHALL distinguish background suspension from competition for the active game.

#### Scenario: The same player returns

- **WHEN** the visible page regains its lock after suspension
- **THEN** it restores current storage without a false pause or exposing the unfurnished board during normal room reconstruction

#### Scenario: Another tab takes over

- **WHEN** another tab holds the game or the lock fails
- **THEN** the previous controller cannot write and a visual copy cannot block the real conflict or error UI
