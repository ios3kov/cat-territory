# Generated from level one

CAT TERRITORY now uses one deterministic generation pipeline for every puzzle.

## Progression contract

The visible size curve is unchanged:

- levels 1–4: 5×5
- levels 5–10: 6×6
- levels 11–16: 7×7
- levels 17–24: 8×8
- later levels keep the existing 8×8 / 9×9 / 10×10 Endless and Moon Run schedule

The first 24 puzzles are no longer stored as region/solution arrays in the bundle. They are generated from the level index, validated for a single solution, required to be solvable by the logical engine, and cached like later puzzles.

## Compatibility

Level indices, unlocked progress, achievements and settings remain compatible. Existing generated levels at index 24+ retain their `endless-v5-*` IDs. Early generated levels use `generated-v1-*` IDs, separating them from older curated puzzles.

The December audit fixes preserve offset-zero generation and base v5 cache keys. Nonzero adaptive variants use `adaptive-v2` keys after correcting difficulty direction. Legacy v5 variants remain readable for session recovery.

The active-puzzle pin stores the complete puzzle before play. Background preparation and later adaptive changes cannot replace that active variant. Recovery preserves unmatched legacy session data before starting a replacement puzzle.

The legacy `source: 'curated'` value is retained for levels 1–24 only as a presentation marker so the existing Chapter UI stays unchanged; it no longer means the puzzle is hardcoded.

## Runtime

All levels use the same resource/worker/cache path. An uncached first launch may briefly show the existing loading state while level 1 is generated; after generation it is persisted and opens synchronously from cache.
