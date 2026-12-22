import { ADAPTIVE_DIFFICULTY_KEY as ADAPTIVE } from './adaptiveDifficulty';
import { HISTORY_LIMIT } from './game';
import { generatedLevelId, isGeneratedLevel } from './infiniteLevels';
import type { CatalogLevel } from './levelCatalog';
import {
  ACTIVE_PUZZLE_KEY as PIN,
  levelSessionKey,
  puzzleIdentity,
  sessionMatchesPuzzle,
} from './puzzleIdentity';
import { countRegionSolutions } from './regionSearch';

const CURRENT = 'cat-territory-current-level-v3';
const MIGRATED = 'cat-territory-progress-migrated-v3';
const AWARDS = 'cat-territory-achievements-v2';
const ROOM = 'cat-territory-finished-room-v1';
const BACKUP = 'cat-territory-transfer-backup-v1';
const JOURNAL = 'cat-territory-transfer-journal-v1';
const LIMIT = 60_000;

type Fields = Record<string, unknown>;
type Transfer = {
  index: number;
  achievements: Fields | null;
  adaptive: Fields | null;
  pin: { index: number; level: CatalogLevel } | null;
  session: Fields | null;
  room: Fields | null;
};

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid game save');
}

function fields(value: unknown, names: string): asserts value is Fields {
  const allowed = names.split(' ');
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((key) => allowed.includes(key)),
  );
}

function counter(n: unknown, max = Number.MAX_SAFE_INTEGER): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
}

function checkAchievements(value: unknown) {
  fields(value, 'stats unlocked');
  const { stats, unlocked } = value;
  fields(
    stats,
    'completed flawless noHint nineByNine tenByTen fastest8 fastest9 fastest10 bestBySize currentFlawlessStreak bestFlawlessStreak apexRuns',
  );
  for (const [key, n] of Object.entries(stats)) {
    if (key === 'bestBySize') {
      fields(n, '5 6 7 8 9 10');
      check(Object.values(n).every((time) => counter(time)));
    } else {
      check(counter(n) || (key.startsWith('fastest') && n === null));
    }
  }
  const ids = ['first', 'ten', 'clean', 'instinct', 'big-cat', 'apex'];
  check(
    Array.isArray(unlocked) &&
      unlocked.length <= ids.length &&
      unlocked.every((id) => ids.includes(id)) &&
      new Set(unlocked).size === unlocked.length,
  );
}

function checkResult(value: Fields) {
  check(
    counter(value.seconds) &&
      counter(value.mistakes, 2) &&
      typeof value.usedHint === 'boolean',
  );
}

function checkAdaptive(value: unknown) {
  fields(value, 'offset direction streak recent');
  check(
    [-2, -1, 0, 1].some((n) => n === value.offset) &&
      [-1, 0, 1].some((n) => n === value.direction) &&
      counter(value.streak, 10) &&
      Array.isArray(value.recent) &&
      value.recent.length <= 10,
  );
  for (const result of value.recent) {
    fields(result, 'levelIndex size seconds mistakes usedHint undos pace');
    checkResult(result);
    check(
      (result.levelIndex === undefined || counter(result.levelIndex)) &&
        counter(result.size, 10) &&
        result.size >= 5 &&
        counter(result.undos) &&
        typeof result.pace === 'number' &&
        Number.isFinite(result.pace) &&
        result.pace >= 0,
    );
  }
}

function checkOrder(order: unknown, board: number[]) {
  check(
    Array.isArray(order) &&
      order.length === board.filter((cell) => cell === 2).length &&
      new Set(order).size === order.length &&
      order.every((i) => counter(i) && board[i] === 2),
  );
}

function checkSession(value: unknown, level: CatalogLevel) {
  fields(
    value,
    'board history catOrder historyCatOrders seconds started mistakes usedHint undos savedAtMs puzzleIdentity',
  );
  const { board, history = [], catOrder, historyCatOrders } = value;
  check(
    Array.isArray(board) &&
      Array.isArray(history) &&
      history.length <= HISTORY_LIMIT &&
      sessionMatchesPuzzle(value, level) &&
      counter(value.seconds) &&
      (value.started === undefined || typeof value.started === 'boolean') &&
      (value.usedHint === undefined || typeof value.usedHint === 'boolean') &&
      (value.mistakes === undefined || counter(value.mistakes, 2)) &&
      (value.undos === undefined || counter(value.undos)) &&
      (value.savedAtMs === undefined || counter(value.savedAtMs)),
  );
  if (catOrder !== undefined) checkOrder(catOrder, board);
  if (historyCatOrders !== undefined) {
    check(
      Array.isArray(historyCatOrders) &&
        historyCatOrders.length === history.length,
    );
    history.forEach((snapshot, i) => checkOrder(historyCatOrders[i], snapshot));
  }
}

// The save is untrusted gameplay data. Never interpret a storage key, a
// permission or a payment field from it, even after server-side redemption.
function validate(value: unknown): asserts value is Transfer {
  fields(value, 'index achievements adaptive pin session room');
  const { index, achievements, adaptive, pin, session, room } = value;
  check(counter(index, Math.floor(Number.MAX_SAFE_INTEGER / 10) - 2));
  if (achievements !== null) checkAchievements(achievements);
  if (adaptive !== null) checkAdaptive(adaptive);
  if (pin === null) {
    check(session === null && room === null);
    return;
  }
  fields(pin, 'schemaVersion generatorVersion index identity level');
  const { level } = pin;
  const active = room === null ? index : index - 1;
  check(
    pin.schemaVersion === 1 &&
      pin.generatorVersion === 5 &&
      active >= 0 &&
      pin.index === active,
  );
  fields(
    level,
    'id name size regions solution difficulty searchNodes logicalScore source chapter chapterName starterCats special',
  );
  check(
    isGeneratedLevel(active, level) &&
      /^[A-Za-z ]{1,48}$/.test(level.name) &&
      pin.identity === puzzleIdentity(level) &&
      countRegionSolutions(level.regions).count === 1,
  );
  if (room !== null) {
    fields(room, 'identity order seconds mistakes usedHint personalBest');
    checkResult(room);
    check(
      session === null &&
        room.identity === pin.identity &&
        typeof room.personalBest === 'boolean',
    );
    const board = Array<number>(level.size ** 2).fill(0);
    level.solution.forEach((col, row) => {
      board[row * level.size + col] = 2;
    });
    checkOrder(room.order, board);
  } else if (session !== null) {
    checkSession(session, level);
  }
}

function readJson(key: string): unknown {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  check(raw.length <= LIMIT);
  return JSON.parse(raw);
}

function encode(text: string) {
  let binary = '';
  for (const byte of new TextEncoder().encode(text))
    binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function makeTransferCode(): string {
  // The old game migrates earlier formats when it opens. An empty or
  // partitioned browser store must never manufacture a level-one transfer.
  const raw = localStorage.getItem(CURRENT);
  check(raw !== null && /^(0|[1-9]\d*)$/.test(raw));
  const index = Number(raw);
  const save = {
    index,
    achievements: readJson(AWARDS),
    adaptive: readJson(ADAPTIVE),
    pin: readJson(PIN),
    session: readJson(levelSessionKey(generatedLevelId(index))),
    room: readJson(ROOM),
  };
  validate(save);
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
  const code = [
    'WCN1',
    Math.floor(Date.now() / 1000),
    nonce,
    encode(JSON.stringify(save)),
  ].join('.');
  check(code.length <= LIMIT);
  return code;
}

function decode(code: string, allowExpired: boolean) {
  check(typeof code === 'string' && code.length <= LIMIT);
  const match = /^WCN1\.(\d{10})\.([a-f0-9]{32})\.([A-Za-z0-9_-]+)$/.exec(code);
  check(match);
  const [, time, nonce, data] = match;
  const age = Math.floor(Date.now() / 1000) - Number(time);
  check(age >= -60 && (allowExpired || age < 1800));
  const binary = atob(data.replace(/-/g, '+').replace(/_/g, '/'));
  const text = new TextDecoder('utf-8', { fatal: true }).decode(
    Uint8Array.from(binary, (c) => c.charCodeAt(0)),
  );
  const save: unknown = JSON.parse(text);
  validate(save);
  // Canonical encoding excludes duplicate JSON keys and alternate padding.
  check(encode(JSON.stringify(save)) === data);
  return { nonce, save };
}

export function inspectTransferCode(code: string, allowExpired = false) {
  const { save } = decode(code, allowExpired);
  return { level: save.index + 1, completed: save.index };
}

// Keep the exact previous values locally, including older session formats.
// Only the current puzzle and its own session ever leave the source browser.
type Snapshot = Record<string, string>;
const fixedKeys = new Set([CURRENT, MIGRATED, AWARDS, ADAPTIVE, PIN, ROOM]);

function gameplayKey(key: string) {
  if (fixedKeys.has(key)) return true;
  const match =
    /^cat-territory-session-v3-(?:generated-v1|endless-v5)-(\d+)-\d+$/.exec(
      key,
    );
  return (
    !!match &&
    counter(Number(match[1])) &&
    levelSessionKey(generatedLevelId(Number(match[1]))) === key
  );
}

function snapshot(): Snapshot {
  const values: Snapshot = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && gameplayKey(key)) {
      const value = localStorage.getItem(key);
      if (value !== null) values[key] = value;
    }
  }
  return values;
}

function checkSnapshot(data: unknown): asserts data is Snapshot {
  check(
    data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      Object.entries(data).every(
        ([key, value]) => gameplayKey(key) && typeof value === 'string',
      ),
  );
}

function write(key: string, value: string | null) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  if (localStorage.getItem(key) !== value) throw new Error('Save unavailable');
}

function replace(values: Snapshot, backup: string | null) {
  // Free the changed entries first so rollback fits under the same quota.
  const previous = snapshot();
  for (const [key, old] of Object.entries(previous))
    if (values[key] !== old) write(key, null);
  if (localStorage.getItem(BACKUP) !== backup) write(BACKUP, null);
  for (const [key, value] of Object.entries(values))
    if (value !== previous[key]) write(key, value);
  if (backup !== null && localStorage.getItem(BACKUP) !== backup)
    write(BACKUP, backup);
}

export function recoverTransfer(): void {
  let raw: string | null;
  try {
    raw = localStorage.getItem(JOURNAL);
  } catch {
    return;
  }
  if (raw === null) return;
  const pending: unknown = JSON.parse(raw);
  fields(pending, 'before backup');
  checkSnapshot(pending.before);
  check(pending.backup === null || typeof pending.backup === 'string');
  replace(pending.before, pending.backup);
  write(JOURNAL, null);
}

function commit(next: Snapshot, nonce: string | null) {
  recoverTransfer();
  const before = snapshot();
  const backup = localStorage.getItem(BACKUP);
  // A retried request must not overwrite the only backup with the same save.
  if (nonce !== null && backup !== null && readBackup().nonce === nonce)
    throw new Error('Already imported');
  // Reserve rollback space before touching gameplay data. Keep the journal
  // until both the replacement and the undo slot are durably visible.
  write(JOURNAL, JSON.stringify({ before, backup }));
  try {
    replace(
      next,
      nonce === null ? null : JSON.stringify({ nonce, values: before }),
    );
    write(JOURNAL, null);
  } catch (error) {
    recoverTransfer();
    throw error;
  }
}

function readBackup() {
  const data: unknown = JSON.parse(localStorage.getItem(BACKUP) ?? 'null');
  fields(data, 'nonce values');
  check(typeof data.nonce === 'string' && /^[a-f0-9]{32}$/.test(data.nonce));
  checkSnapshot(data.values);
  return { nonce: data.nonce, values: data.values };
}

export function isTransferInstalled(code: string): boolean {
  try {
    return code.length <= LIMIT && readBackup().nonce === code.split('.', 3)[2];
  } catch {
    return false;
  }
}

export function hasTransferBackup(): boolean {
  try {
    readBackup();
    return true;
  } catch {
    return false;
  }
}

export function restoreTransferBackup(): void {
  recoverTransfer();
  commit(readBackup().values, null);
}

// Only the authenticated restore path may opt out of the clipboard deadline.
export function installTransferCode(code: string, allowExpired = false): void {
  const { save, nonce } = decode(code, allowExpired);
  const values: Snapshot = { [CURRENT]: String(save.index), [MIGRATED]: '1' };
  if (save.achievements) values[AWARDS] = JSON.stringify(save.achievements);
  if (save.adaptive) values[ADAPTIVE] = JSON.stringify(save.adaptive);
  if (save.pin) values[PIN] = JSON.stringify(save.pin);
  if (save.room) values[ROOM] = JSON.stringify(save.room);
  if (save.session)
    values[levelSessionKey(generatedLevelId(save.index))] = JSON.stringify(
      save.session,
    );
  commit(values, nonce);
}
