import { hasGameOwnership } from './gameOwnership';
import {
  generatedLevelId,
  isGeneratedLevel,
  readLegacyGenerated,
  readGenerated,
} from './infiniteLevels';
import type { CatalogLevel } from './levelCatalog';
import { storageGet, storageSet } from './storage';

export const ACTIVE_PUZZLE_KEY = 'cat-territory-active-puzzle-v1';
export const SESSION_RECOVERY_PREFIX = 'cat-territory-session-recovery-v1-';
export const levelSessionKey = (id: string) => `cat-territory-session-v3-${id}`;

type PinnedPuzzle = {
  schemaVersion: 1;
  generatorVersion: 5;
  index: number;
  identity: string;
  level: CatalogLevel;
};
let memoryPin: PinnedPuzzle | null = null;

// An exact, bounded description avoids hash collisions when comparing saves.
export function puzzleIdentity(level: CatalogLevel) {
  return JSON.stringify([
    level.id,
    level.size,
    level.regions,
    level.solution,
    level.starterCats,
  ]);
}

export function sessionMatchesPuzzle(value: unknown, level: CatalogLevel) {
  if (!value || typeof value !== 'object') return false;
  const saved = value as {
    board?: unknown;
    history?: unknown;
    puzzleIdentity?: unknown;
  };
  if (
    saved.puzzleIdentity !== undefined &&
    saved.puzzleIdentity !== puzzleIdentity(level)
  )
    return false;
  const matches = (board: unknown) =>
    Array.isArray(board) &&
    board.length === level.size * level.size &&
    board.every(
      (cell, index) =>
        cell === 0 ||
        cell === 1 ||
        (cell === 2 &&
          level.solution[Math.floor(index / level.size)] ===
            index % level.size),
    ) &&
    level.starterCats.every((index) => board[index] === 2);
  return (
    matches(saved.board) &&
    (saved.history === undefined ||
      (Array.isArray(saved.history) && saved.history.every(matches)))
  );
}

export function readPinnedPuzzle(index: number): CatalogLevel | null {
  try {
    const saved = JSON.parse(
      storageGet(ACTIVE_PUZZLE_KEY) ?? 'null',
    ) as PinnedPuzzle | null;
    if (
      saved?.schemaVersion === 1 &&
      saved.generatorVersion === 5 &&
      saved.index === index &&
      isGeneratedLevel(index, saved.level) &&
      saved.identity === puzzleIdentity(saved.level)
    )
      return saved.level;
  } catch {
    /* A failed write must not change the puzzle during this page session. */
  }
  return memoryPin?.index === index ? memoryPin.level : null;
}

export function pinPuzzle(index: number, level: CatalogLevel) {
  if (!hasGameOwnership()) return;
  const saved: PinnedPuzzle = {
    schemaVersion: 1,
    generatorVersion: 5,
    index,
    identity: puzzleIdentity(level),
    level,
  };
  memoryPin = saved;
  storageSet(ACTIVE_PUZZLE_KEY, JSON.stringify(saved));
}

// These are the existing v5 variant keys. Keep them in the migration path even
// when future adaptive generation changes its own cache namespace.
export function findSavedPuzzle(index: number, preferredOffset: number) {
  const raw = storageGet(levelSessionKey(generatedLevelId(index)));
  if (!raw) return null;
  try {
    const saved: unknown = JSON.parse(raw);
    for (const offset of new Set([preferredOffset, 0, -1, -2, 1])) {
      for (const candidate of [
        readLegacyGenerated(index, offset),
        readGenerated(index, offset),
      ])
        if (candidate && sessionMatchesPuzzle(saved, candidate))
          return candidate;
    }
  } catch {
    /* Session validation handles malformed data separately. */
  }
  return null;
}

// Keep the exact old payload before replacing an unmatched or legacy save.
// Recovery is best-effort: a board alone cannot identify unknown geometry.
export function preserveLevelSession(id: string, raw: string) {
  if (!hasGameOwnership()) return false;
  let hash = 2166136261;
  for (let index = 0; index < raw.length; index++)
    hash = Math.imul(hash ^ raw.charCodeAt(index), 16777619);
  const prefix = `${SESSION_RECOVERY_PREFIX}${id}-${(hash >>> 0).toString(16)}`;
  let key = prefix,
    suffix = 0;
  for (;;) {
    const existing = storageGet(key);
    if (existing === raw) return true;
    if (existing === null) return storageSet(key, raw);
    key = `${prefix}-${++suffix}`;
  }
}
