import { recordLevelCompletion } from './achievements';
import {
  recordAdaptiveResult,
  type AdaptiveResult,
} from './adaptiveDifficulty';
import { hasGameOwnership } from './gameOwnership';
import { completeLevel } from './progress';
import { getCatOrder, rememberCatOrder } from './catOrder';
import type { CellState, Level } from './game';
import { puzzleIdentity, readPinnedPuzzle } from './puzzleIdentity';
import { getSolveResult, type SolveResult } from './score';
import { storageGet, storageRemove, storageSet } from './storage';

const ROOM_KEY = 'cat-territory-finished-room-v1';

// Unlock immediately, but keep the exact painted room until the next puzzle
// takes ownership of the pin. Reopening the room must never score another win.
export function saveFinishedRoom(
  level: Level,
  board: CellState[],
  result: SolveResult & { personalBest: boolean },
) {
  if (!hasGameOwnership()) return;
  const { seconds, mistakes, usedHint, personalBest } = result;
  storageSet(
    ROOM_KEY,
    JSON.stringify({
      identity: puzzleIdentity(level),
      order: getCatOrder(board),
      seconds,
      mistakes,
      usedHint,
      personalBest,
    }),
  );
}

export function readFinishedRoom(unlocked: number) {
  if (unlocked < 1) return null;
  const raw = storageGet(ROOM_KEY);
  if (!raw) return null;
  const level = readPinnedPuzzle(unlocked - 1);
  if (!level) return null;
  try {
    const { identity, order, seconds, mistakes, usedHint, personalBest } =
      JSON.parse(raw);
    if (
      identity !== puzzleIdentity(level) ||
      !Number.isSafeInteger(seconds) ||
      seconds < 0 ||
      !Number.isInteger(mistakes) ||
      mistakes < 0 ||
      mistakes > 2 ||
      typeof usedHint !== 'boolean' ||
      typeof personalBest !== 'boolean' ||
      !Array.isArray(order) ||
      order.length !== level.size
    )
      return null;
    const board = Array<CellState>(level.size * level.size).fill(0);
    level.solution.forEach((col, row) => {
      board[row * level.size + col] = 2;
    });
    return {
      level,
      board: rememberCatOrder(board, order),
      summary: {
        ...getSolveResult(level.size, seconds, mistakes, usedHint),
        personalBest,
      },
    };
  } catch {
    return null;
  }
}

export function clearFinishedRoom() {
  if (hasGameOwnership()) storageRemove(ROOM_KEY);
}

// The browser lock serializes this synchronous transition across game tabs.
// Advancing progress makes replayed completion effects idempotent.
export function recordGameCompletion(
  input: AdaptiveResult & { levelIndex: number },
) {
  if (!hasGameOwnership()) return null;
  const progress = completeLevel(input.levelIndex);
  const achievements = progress.firstCompletion
    ? recordLevelCompletion(input)
    : [];
  if (progress.firstCompletion) recordAdaptiveResult(input);
  return { ...progress, achievements };
}
