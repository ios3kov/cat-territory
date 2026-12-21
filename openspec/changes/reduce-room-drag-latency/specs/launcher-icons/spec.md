## Purpose

Match the saved shortcut to the kitten and colors that players see in Where Cats Nap.

## ADDED Requirements

### Requirement: Recognizable home screen shortcut

The app SHALL provide Where Cats Nap metadata, opaque square artwork and an adaptive icon with a safe central subject.

#### Scenario: A player saves the game

- **WHEN** a browser reads the page and manifest
- **THEN** the 180px touch icon, 192px and 512px icons and independent maskable icon resolve and preserve the existing launch URL

#### Scenario: Offline relaunch

- **WHEN** the cached game starts offline
- **THEN** the exact icon URLs still decode at their declared sizes
