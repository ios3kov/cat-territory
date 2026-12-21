import { useRestartConfirmation } from './useRestartConfirmation';
import { usePuzzleHints } from './usePuzzleHints';
import { useGameClock } from './useGameClock';
import { useBoardState } from './useBoardState';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getAchievementSnapshot,
  getBestTimeForSize,
  syncAchievementProgress,
  type Achievement,
} from './achievements';
import { playSound } from './audio';
import {
  boardsEqual,
  activateLevel,
  createInitialBoard,
  findConflicts,
  getLevel,
  prewarmLevel,
  prepareLevel,
  type CellState,
} from './game';
import { haptic } from './haptics';
import { readUnlockedLevel } from './progress';
import {
  clearFinishedRoom,
  readFinishedRoom,
  recordGameCompletion,
  saveFinishedRoom,
} from './gameCompletion';
import { hasGameOwnership } from './gameOwnership';
import { getSolveResult, type SolveResult } from './score';
import { clearTimer, runWhenIdle, scheduleTimer } from './scheduler';
import {
  clearLevelSession,
  hasLevelSession,
  loadLevelSession,
} from './session';
import { useBoardGestures } from './useBoardGestures';
import { useCellFeedback } from './useCellFeedback';
import { flushSync } from 'react-dom';
import { useSessionPersistence } from './useSessionPersistence';
import { trackGameplayEvent } from './telemetry';
type InitialGameState = {
  levelIndex: number;
  unlockedLevelIndex: number;
  level: ReturnType<typeof getLevel>;
  session: ReturnType<typeof loadLevelSession>;
  room: ReturnType<typeof readFinishedRoom>;
  unmatchedSave: boolean;
};
export type CompletionSummary = SolveResult & { personalBest: boolean };
function createInitialGameState(): InitialGameState {
  const unlockedLevelIndex = readUnlockedLevel(),
    room = readFinishedRoom(unlockedLevelIndex),
    level = room?.level ?? activateLevel(unlockedLevelIndex),
    session = room ? null : loadLevelSession(level.id, level.size, level);
  syncAchievementProgress(unlockedLevelIndex);
  return {
    levelIndex: room ? unlockedLevelIndex - 1 : unlockedLevelIndex,
    room,
    unlockedLevelIndex,
    level,
    session,
    unmatchedSave: !room && !session && hasLevelSession(level.id),
  };
}
export function useGameController(autoMarksEnabled: boolean) {
  const initialRef = useRef<InitialGameState | null>(null);
  if (!initialRef.current) initialRef.current = createInitialGameState();
  const initial = initialRef.current,
    initialLevel = initial.level;
  const [levelIndex, setLevelIndex] = useState(initial.levelIndex),
    [unlockedLevelIndex, setUnlockedLevelIndex] = useState(
      initial.unlockedLevelIndex,
    ),
    [board, setBoard] = useBoardState(
      initial.room?.board ??
        initial.session?.board ??
        createInitialBoard(initialLevel),
    ),
    [history, setHistory] = useState<CellState[][]>(
      initial.session?.history ?? [],
    ),
    [mistakes, setMistakes] = useState(
      initial.room?.summary.mistakes ?? initial.session?.mistakes ?? 0,
    ),
    [mistakeNotice, setMistakeNotice] = useState<string | null>(null),
    [recoveryNotice, setRecoveryNotice] = useState(initial.unmatchedSave),
    [mistakeCell, setMistakeCell] = useState<number | null>(null),
    [correctCell, setCorrectCell] = useState<number | null>(null),
    [completionSummary, setCompletionSummary] =
      useState<CompletionSummary | null>(initial.room?.summary ?? null),
    [restartingFromMistakes, setRestartingFromMistakes] = useState(false),
    [won, setWon] = useState(!!initial.room),
    [completionReady, setCompletionReady] = useState(!!initial.room),
    [, refreshNextLevelPreview] = useState(0),
    [idleHelpVisible, setIdleHelpVisible] = useState(false),
    [achievementQueue, setAchievementQueue] = useState<Achievement[]>([]),
    [achievementCount, setAchievementCount] = useState(
      () => getAchievementSnapshot().filter((i) => i.unlocked).length,
    ),
    cellFeedback = useCellFeedback();
  const {
    armed: restartArmed,
    cancel: cancelRestart,
    confirm: confirmRestart,
  } = useRestartConfirmation();
  const {
    usedHint,
    getUsedHint,
    hintInfo,
    hintRevealed,
    dismissHint,
    resetHints,
    requestHint,
  } = usePuzzleHints(
    initial.room?.summary.usedHint ?? initial.session?.usedHint,
  );
  const {
    seconds,
    readSeconds,
    started: timerStarted,
    start: startTimer,
    stop: stopTimer,
    restore: restoreClock,
  } = useGameClock(
    initial.room
      ? { seconds: initial.room.summary.seconds, started: false }
      : initial.session,
    won || restartingFromMistakes,
  );
  const mistakesRef = useRef(mistakes),
    idleHelpTimer = useRef<number | null>(null),
    mistakeRestartTimer = useRef<number | null>(null),
    mistakeFeedbackTimer = useRef<number | null>(null),
    correctFeedbackTimer = useRef<number | null>(null),
    mistakeNoticeTimer = useRef<number | null>(null),
    achievementToastTimer = useRef<number | null>(null),
    undoCountRef = useRef(initial.session?.undos ?? 0),
    completedLevelRef = useRef<string | null>(null),
    trackedLevelStartRef = useRef<string | null>(
      initial.room?.level.id ?? null,
    ),
    trackedFirstMoveRef = useRef<string | null>(null);
  const level = useMemo(() => getLevel(levelIndex), [levelIndex]),
    pristineBoard = useMemo(() => createInitialBoard(level), [level]),
    fixedCells = useMemo(() => new Set(level.starterCats), [level]),
    conflicts = useMemo(() => findConflicts(board, level), [board, level]),
    catCount = useMemo(() => board.filter((v) => v === 2).length, [board]),
    solved = catCount === level.size && conflicts.size === 0,
    shouldPersist =
      mistakes < 3 &&
      !restartingFromMistakes &&
      !won &&
      (timerStarted || !boardsEqual(board, pristineBoard));
  const pendingMark = useRef<() => void>(() => {});
  useSessionPersistence({
    finishInput: () => flushSync(() => pendingMark.current()),
    levelId: level.id,
    level,
    board,
    readSeconds,
    history,
    started: timerStarted,
    mistakes,
    usedHint,
    undos: undoCountRef.current,
    persist: shouldPersist,
  });
  const track = (name: Parameters<typeof trackGameplayEvent>[0]) =>
      trackGameplayEvent(name, level.id, levelIndex, seconds),
    showMistakeNotice = (message: string, duration = 1200) => {
      setMistakeNotice(message);
      scheduleTimer(mistakeNoticeTimer, () => setMistakeNotice(null), duration);
    };
  const registerCorrectCat = (idx: number) => {
    clearTimer(correctFeedbackTimer);
    setCorrectCell(idx);
    setIdleHelpVisible(false);
    playSound('correct');
    scheduleTimer(correctFeedbackTimer, () => setCorrectCell(null), 520);
  };
  const registerMistake = (idx: number, restore: () => void) => {
    if (won || restartingFromMistakes || mistakeCell !== null) return;
    const next = Math.min(3, mistakesRef.current + 1);
    mistakesRef.current = next;
    setMistakes(next);
    setMistakeCell(idx);
    setIdleHelpVisible(false);
    playSound(next === 3 ? 'strikeout' : 'mistake');
    track('mistake');
    if (next < 3) {
      showMistakeNotice(`Wrong spot · Mistake ${next}/3`);
      haptic('mistake');
      mistakeFeedbackTimer.current = window.setTimeout(() => {
        restore();
        setMistakeCell(null);
        mistakeFeedbackTimer.current = null;
      }, 520);
      return;
    }
    showMistakeNotice('3 mistakes — restarting…', 900);
    setRestartingFromMistakes(true);
    track('mistake_restart');
    haptic('strikeout');
    clearTimer(mistakeRestartTimer);
    mistakeRestartTimer.current = window.setTimeout(
      () => resetCurrentLevel(true),
      520,
    );
  };
  const gestures = useBoardGestures({
    history,
    autoMarksEnabled,
    board,
    level,
    setBoard,
    setHistory,
    disabled: won || restartingFromMistakes || mistakeCell !== null,
    fixedCells,
    onBoardInteraction: () => {
      setRecoveryNotice(false);
      dismissHint();
      setIdleHelpVisible(false);
      clearTimer(idleHelpTimer);
      if (timerStarted && !won && !restartingFromMistakes)
        idleHelpTimer.current = window.setTimeout(
          () => setIdleHelpVisible(true),
          45000,
        );
    },
    onCellChange: (idx, mode, source) => {
      const kind =
        source === 'swipe'
          ? mode === 'erase'
            ? 'swipe-erase'
            : 'swipe-paint'
          : mode;
      // The finger already drew the mark. Do not replay it on confirmation.
      if (source !== 'touch') cellFeedback.flashCell(idx, kind);
      if (source !== 'auto') playSound(mode === 'erase' ? 'erase' : 'mark');
    },
    onCellsChange: (cells, mode, source) => {
      const kind =
        source === 'swipe'
          ? mode === 'erase'
            ? 'swipe-erase'
            : 'swipe-paint'
          : mode;
      cellFeedback.flashCells(
        cells.map(({ idx }) => idx),
        kind,
        260,
        source === 'auto'
          ? new Map(cells.map(({ idx, delayMs }) => [idx, delayMs]))
          : undefined,
      );
      if (source === 'swipe') playSound(mode === 'erase' ? 'erase' : 'mark');
    },
    onCatRemoved: () => {
      playSound('catRemove');
    },
    onCorrectCat: registerCorrectCat,
    onMistake: registerMistake,
    onFirstInteraction: () => {
      startTimer();
      if (trackedFirstMoveRef.current !== level.id) {
        trackedFirstMoveRef.current = level.id;
        track('first_move');
      }
    },
  });
  pendingMark.current = gestures.finishPendingMark;
  function resetCurrentLevel(fromMistakes = false) {
    gestures.resetInteraction();
    cellFeedback.clear();
    [mistakeRestartTimer, mistakeFeedbackTimer, correctFeedbackTimer].forEach(
      clearTimer,
    );
    clearLevelSession(level.id, level);
    setBoard(createInitialBoard(level));
    setHistory([]);
    setWon(false);
    completedLevelRef.current = null;
    setCompletionReady(false);
    setCompletionSummary(null);
    setRecoveryNotice(false);
    cancelRestart();
    restoreClock();
    mistakesRef.current = 0;
    setMistakes(0);
    resetHints();
    undoCountRef.current = 0;
    setIdleHelpVisible(false);
    setMistakeCell(null);
    setCorrectCell(null);
    setRestartingFromMistakes(false);
    trackedFirstMoveRef.current = null;
    if (fromMistakes)
      showMistakeNotice('Three mistakes — level restarted.', 1600);
    else {
      clearTimer(mistakeNoticeTimer);
      setMistakeNotice(null);
    }
  }
  useEffect(() => {
    if (trackedLevelStartRef.current !== level.id) {
      trackedLevelStartRef.current = level.id;
      trackGameplayEvent('level_start', level.id, levelIndex, seconds);
    }
  }, [level.id, levelIndex, seconds]);
  useEffect(() => {
    // Prepare the next territory while the player is still solving this one.
    // Generation itself runs in a Worker; requestIdleCallback only keeps worker
    // startup away from the first render/input burst.
    return runWhenIdle(() => prewarmLevel(levelIndex + 1), 1200, 700);
  }, [levelIndex]);
  useEffect(() => {
    cancelRestart();
  }, [board, levelIndex, cancelRestart]);
  useEffect(() => {
    setIdleHelpVisible(false);
    clearTimer(idleHelpTimer);
    if (timerStarted && !won && !restartingFromMistakes && !hintInfo)
      idleHelpTimer.current = window.setTimeout(
        () => setIdleHelpVisible(true),
        45000,
      );
    return () => clearTimer(idleHelpTimer);
  }, [board, hintInfo, levelIndex, timerStarted, won, restartingFromMistakes]);
  useEffect(() => {
    if (
      !solved ||
      won ||
      !hasGameOwnership() ||
      completedLevelRef.current === level.id
    )
      return;
    completedLevelRef.current = level.id;
    const finalSeconds = stopTimer();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setWon(true);
    // With no celebration delay the result belongs to the winning render.
    setCompletionReady(reduced);
    if (reduced) playSound('win');
    trackGameplayEvent('level_complete', level.id, levelIndex, finalSeconds);
    haptic('win');
    clearLevelSession(level.id, level);
    const previousBest = getBestTimeForSize(level.size),
      summary: CompletionSummary = {
        ...getSolveResult(level.size, finalSeconds, mistakes, getUsedHint()),
        personalBest: previousBest === null || finalSeconds < previousBest,
      };
    setCompletionSummary(summary);
    const progress = recordGameCompletion({
      levelIndex,
      size: level.size,
      seconds: finalSeconds,
      mistakes,
      usedHint: getUsedHint(),
      undos: undoCountRef.current,
    });
    if (!progress) return;
    saveFinishedRoom(level, board, summary);
    if (progress.unlockedIndex !== unlockedLevelIndex)
      setUnlockedLevelIndex(progress.unlockedIndex);
    const unlocked = progress.achievements;
    setAchievementCount(
      getAchievementSnapshot().filter((i) => i.unlocked).length,
    );
    if (unlocked.length) setAchievementQueue((q) => [...q, ...unlocked]);
  }, [
    level,
    board,
    getUsedHint,
    levelIndex,
    mistakes,
    stopTimer,
    solved,
    unlockedLevelIndex,
    won,
  ]);
  // Manage the handoff independently from awarding the win. A remount can
  // restart this timer without repeating any completion effects.
  useEffect(() => {
    if (!won || completionReady) return;
    const timer = window.setTimeout(() => {
      playSound('win');
      setCompletionReady(true);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [won, completionReady]);
  useEffect(() => {
    if (!won) return;
    let active = true;
    void prepareLevel(levelIndex + 1)
      .then(() => {
        if (active) refreshNextLevelPreview((revision) => revision + 1);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [levelIndex, won]);
  useEffect(() => {
    const current = achievementQueue[0];
    if (!current) return;
    playSound(current.secret ? 'secretAchievement' : 'achievement');
    haptic(current.secret ? 'secretAchievement' : 'achievement');
    clearTimer(achievementToastTimer);
    achievementToastTimer.current = window.setTimeout(() => {
      setAchievementQueue((q) => q.slice(1));
      achievementToastTimer.current = null;
    }, 2800);
    return () => clearTimer(achievementToastTimer);
  }, [achievementQueue]);
  useEffect(
    () => () => {
      [
        idleHelpTimer,
        mistakeRestartTimer,
        mistakeFeedbackTimer,
        correctFeedbackTimer,
        mistakeNoticeTimer,
        achievementToastTimer,
      ].forEach(clearTimer);
    },
    [],
  );
  const undo = () => {
      if (gestures.cancelPreview()) return;
      const previous = history.at(-1);
      if (!previous || won || restartingFromMistakes || mistakeCell !== null)
        return;
      gestures.resetInteraction();
      cellFeedback.flashDiff(board, previous);
      setBoard(previous);
      setHistory((h) => h.slice(0, -1));
      playSound('rollback');
      haptic('undo');
      undoCountRef.current = Math.min(
        Number.MAX_SAFE_INTEGER,
        undoCountRef.current + 1,
      );
      track('undo');
    },
    restart = () => {
      if (restartingFromMistakes || mistakeCell !== null) return;
      const has =
        !boardsEqual(board, pristineBoard) || mistakes > 0 || usedHint;
      if (!has) return;
      if (!confirmRestart()) {
        track('restart_arm');
        return;
      }
      track('restart_confirm');
      playSound('restart');
      haptic('restart');
      resetCurrentLevel();
    },
    hint = () => {
      if (won || restartingFromMistakes || mistakeCell !== null) return;
      startTimer();
      gestures.resetInteraction();
      const action = requestHint(
        level,
        board,
        'No forced move is available from the current marks. Recheck the board and clear any uncertain X marks.',
      );
      if (action === 'reveal') track('hint_reveal');
      if (action === 'open') {
        track('hint_open');
        setIdleHelpVisible(false);
      }
    },
    refreshAchievementCount = () =>
      setAchievementCount(
        getAchievementSnapshot().filter((i) => i.unlocked).length,
      );
  const nextLevelBusy = useRef(false),
    mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const nextLevel = async () => {
    const next = levelIndex + 1;
    if (!won || next > unlockedLevelIndex || nextLevelBusy.current) return;
    nextLevelBusy.current = true;
    try {
      await prepareLevel(next);
      if (!mounted.current) return;
      if (!mounted.current) return;
      gestures.resetInteraction();
      cellFeedback.clear();
      playSound('next');
      const l = activateLevel(next),
        saved = loadLevelSession(l.id, l.size, l),
        restoredSeconds = saved?.seconds ?? 0,
        restoredStarted = saved?.started ?? false,
        restoredMistakes = saved?.mistakes ?? 0,
        restoredHint = saved?.usedHint ?? false;
      clearFinishedRoom();
      setLevelIndex(next);
      setBoard(saved?.board ?? createInitialBoard(l));
      setHistory(saved?.history ?? []);
      setWon(false);
      completedLevelRef.current = null;
      setCompletionReady(false);
      setCompletionSummary(null);
      setRecoveryNotice(!saved && hasLevelSession(l.id));
      cancelRestart();
      setMistakeNotice(null);
      setMistakeCell(null);
      setCorrectCell(null);
      setRestartingFromMistakes(false);
      restoreClock(restoredSeconds, restoredStarted);
      mistakesRef.current = restoredMistakes;
      setMistakes(restoredMistakes);
      resetHints(restoredHint);
      undoCountRef.current = saved?.undos ?? 0;
      trackedFirstMoveRef.current = null;
    } finally {
      nextLevelBusy.current = false;
    }
  };
  return {
    level,
    levelIndex,
    restoredRoom: !!initial.room && levelIndex === initial.levelIndex,
    resumed:
      (!!initial.session || !!initial.room) &&
      levelIndex === initial.levelIndex,
    board,
    history,
    seconds,
    timerStarted,
    mistakes,
    usedHint,
    mistakeNotice,
    recoveryNotice,
    dismissRecoveryNotice: () => setRecoveryNotice(false),
    mistakeCell,
    correctCell,
    completionSummary,
    restartingFromMistakes,
    won,
    completionReady,
    restartArmed,
    conflicts,
    catCount,
    hintInfo,
    hintRevealed,
    idleHelpVisible,
    achievementToast: achievementQueue[0] ?? null,
    achievementCount,
    refreshAchievementCount,
    cellFeedback: cellFeedback.effects,
    gestures,
    undo,
    restart,
    hint,
    dismissHint,
    nextLevel,
  };
}
