import { getCatOrder, rememberCatOrder } from './catOrder';
import { HISTORY_LIMIT, type Level, type CellState } from './game';
import { storageGet, storageRemove, storageSet } from './storage';
import {
  levelSessionKey,
  preserveLevelSession,
  puzzleIdentity,
  sessionMatchesPuzzle,
} from './puzzleIdentity';
type LevelSession = {
  board: CellState[];
  catOrder?: unknown;
  historyCatOrders?: unknown;
  history: CellState[][];
  seconds: number;
  started: boolean;
  mistakes: number;
  usedHint: boolean;
  undos: number;
  savedAtMs?: number;
  puzzleIdentity?: string;
};
const sessionKey = levelSessionKey;
const undoCount = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : 0;
const isCell = (v: unknown): v is CellState => v === 0 || v === 1 || v === 2;
const isBoard = (v: unknown, size: number): v is CellState[] =>
  Array.isArray(v) && v.length === size * size && v.every(isCell);
const isHistory = (v: unknown, size: number): v is CellState[][] =>
  Array.isArray(v) &&
  v.length <= HISTORY_LIMIT &&
  v.every((b) => isBoard(b, size));
function parseSession(raw: string | null, size: number): LevelSession | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<LevelSession>;
    if (
      !p ||
      typeof p !== 'object' ||
      (p.puzzleIdentity !== undefined &&
        typeof p.puzzleIdentity !== 'string') ||
      (p.savedAtMs !== undefined &&
        (!Number.isFinite(p.savedAtMs) || p.savedAtMs < 0)) ||
      !isBoard(p.board, size) ||
      (p.history !== undefined && !isHistory(p.history, size)) ||
      !Number.isFinite(p.seconds) ||
      Number(p.seconds) < 0 ||
      (p.started !== undefined && typeof p.started !== 'boolean') ||
      (p.mistakes !== undefined &&
        (!Number.isInteger(p.mistakes) || p.mistakes < 0 || p.mistakes > 2)) ||
      (p.usedHint !== undefined && typeof p.usedHint !== 'boolean')
    )
      return null;
    const started = p.started ?? false,
      savedAt = p.savedAtMs,
      elapsed =
        started && savedAt !== undefined
          ? Math.max(0, Math.floor((Date.now() - savedAt) / 1000))
          : 0;
    const snapshots = p.history ?? [];
    snapshots.forEach((board, index) =>
      rememberCatOrder(
        board,
        Array.isArray(p.historyCatOrders)
          ? p.historyCatOrders[index]
          : undefined,
      ),
    );
    rememberCatOrder(p.board, p.catOrder);
    return {
      board: p.board,
      history: p.history ?? [],
      seconds: Math.floor(Number(p.seconds)) + elapsed,
      started,
      mistakes: p.mistakes ?? 0,
      usedHint: p.usedHint ?? false,
      undos: undoCount(p.undos),
      savedAtMs: savedAt,
      puzzleIdentity: p.puzzleIdentity,
    };
  } catch {
    return null;
  }
}
export function loadLevelSession(id: string, size: number, level?: Level) {
  const key = sessionKey(id),
    raw = storageGet(key),
    parsed = parseSession(raw, size);
  const session =
    parsed && (!level || sessionMatchesPuzzle(parsed, level)) ? parsed : null;
  if (raw && parsed && level && (!session || !parsed.puzzleIdentity))
    preserveLevelSession(id, raw);
  // A different puzzle does not make a structurally valid save corrupt.
  // Retain it until a successful backup makes a replacement safe.
  if (raw && !parsed) storageRemove(key);
  return session;
}
export function hasLevelSession(id: string) {
  return storageGet(sessionKey(id)) !== null;
}
function canReplaceSession(id: string, raw: string, level?: Level) {
  const previous = level ? parseSession(raw, level.size) : null;
  return (
    (previous?.puzzleIdentity &&
      level &&
      sessionMatchesPuzzle(previous, level)) ||
    preserveLevelSession(id, raw)
  );
}
export function saveLevelSession(
  id: string,
  board: CellState[],
  seconds: number,
  history: CellState[][],
  started: boolean,
  mistakes: number,
  usedHint = false,
  level?: Level,
  undos = 0,
) {
  const existing = storageGet(sessionKey(id));
  if (existing && !canReplaceSession(id, existing, level)) return false;
  return storageSet(
    sessionKey(id),
    JSON.stringify({
      board,
      history: history.slice(-HISTORY_LIMIT),
      catOrder: getCatOrder(board),
      historyCatOrders: history.slice(-HISTORY_LIMIT).map(getCatOrder),
      seconds: Math.max(0, Math.floor(seconds)),
      started,
      mistakes: Math.min(Math.max(Math.floor(mistakes), 0), 2),
      usedHint,
      undos: undoCount(undos),
      savedAtMs: Date.now(),
      ...(level ? { puzzleIdentity: puzzleIdentity(level) } : {}),
    }),
  );
}
export function clearLevelSession(id: string, level?: Level) {
  const existing = storageGet(sessionKey(id));
  if (existing && !canReplaceSession(id, existing, level)) return false;
  storageRemove(sessionKey(id));
  return true;
}
