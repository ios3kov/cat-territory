import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import {
  DOUBLE_TAP_MS,
  DRAG_THRESHOLD_PX,
  HISTORY_LIMIT,
  TOUCH_DOUBLE_TAP_MS,
  TOUCH_DRAG_THRESHOLD_PX,
  applySmartMarks,
  type CellState,
  type Level,
} from './game';
import { haptic } from './haptics';
type DragMode = 'paint' | 'erase';
type InputSource = 'tap' | 'swipe' | 'auto';
type DragState = {
  startIdx: number;
  startX: number;
  startY: number;
  pointerType: string;
  moved: boolean;
  historySaved: boolean;
  mode: DragMode;
  visited: Set<number>;
  snapshot: CellState[];
};
type Options = {
  board: CellState[];
  level: Level;
  setBoard: Dispatch<SetStateAction<CellState[]>>;
  setHistory: Dispatch<SetStateAction<CellState[][]>>;
  disabled: boolean;
  autoMarksEnabled: boolean;
  fixedCells: Set<number>;
  onFirstInteraction?: () => void;
  onBoardInteraction?: () => void;
  onCellChange?: (idx: number, mode: DragMode, source: InputSource) => void;
  onCellsChange?: (
    cells: { idx: number; delayMs: number }[],
    mode: DragMode,
    source: InputSource,
  ) => void;
  onCatRemoved?: () => void;
  onCorrectCat?: (idx: number) => void;
  onMistake?: (idx: number, restore: () => void) => void;
};
export function useBoardGestures({
  board,
  level,
  setBoard,
  setHistory,
  disabled,
  autoMarksEnabled,
  fixedCells,
  onFirstInteraction,
  onBoardInteraction,
  onCellChange,
  onCellsChange,
  onCatRemoved,
  onCorrectCat,
  onMistake,
}: Options) {
  const boardRef = useRef(board),
    lastTap = useRef<{
      idx: number;
      time: number;
      timer: number;
      pointerType: string;
    } | null>(null),
    dragRef = useRef<DragState | null>(null),
    feedbackLocked = useRef(false),
    moveFrameRef = useRef<number | null>(null),
    pendingMoveRef = useRef<{ x: number; y: number } | null>(null),
    smartMarkTimersRef = useRef<number[]>([]),
    smartFinalRef = useRef<CellState[] | null>(null);
  const clearPendingTap = () => {
    const tap = lastTap.current;
    if (tap) window.clearTimeout(tap.timer);
    lastTap.current = null;
  };
  useLayoutEffect(() => {
    boardRef.current = board;
  }, [board]);
  const clearSmartMarkTimers = () => {
    for (const timer of smartMarkTimersRef.current) clearTimeout(timer);
    smartMarkTimersRef.current = [];
    smartFinalRef.current = null;
    feedbackLocked.current = false;
  };
  useEffect(
    () => () => {
      if (moveFrameRef.current !== null)
        cancelAnimationFrame(moveFrameRef.current);
      moveFrameRef.current = null;
      pendingMoveRef.current = null;
      clearPendingTap();
      clearSmartMarkTimers();
    },
    [],
  );
  const isSolutionCell = (idx: number) =>
    level.solution[Math.floor(idx / level.size)] === idx % level.size;
  const commitBoard = (next: CellState[]) => {
    const previous = boardRef.current;
    setHistory((current) => [...current.slice(-(HISTORY_LIMIT - 1)), previous]);
    boardRef.current = next;
    setBoard(next);
  };

  // Cat placement and explicit backfill share the same timer/feedback owner.
  const animateSmartMarks = (
    firstFrame: CellState[],
    finalBoard: CellState[],
    catIndices: number[],
  ) => {
    clearSmartMarkTimers();
    const distance = (cell: number) =>
      Math.min(
        ...catIndices.map((cat) =>
          Math.hypot(
            Math.floor(cell / level.size) - Math.floor(cat / level.size),
            (cell % level.size) - (cat % level.size),
          ),
        ),
      );
    const smartMarks = finalBoard
      .flatMap((value, cell) =>
        value === 1 && firstFrame[cell] === 0 ? [cell] : [],
      )
      .sort((a, b) => distance(a) - distance(b) || a - b);
    if (
      !smartMarks.length ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      boardRef.current = finalBoard;
      setBoard(finalBoard);
      return;
    }
    feedbackLocked.current = true;
    smartFinalRef.current = finalBoard;
    const stepMs = Math.min(34, 360 / smartMarks.length),
      maxRenderFrames = 28,
      batchSize = Math.max(1, Math.ceil(smartMarks.length / maxRenderFrames));
    for (let start = 0; start < smartMarks.length; start += batchSize) {
      const batch = smartMarks.slice(start, start + batchSize),
        timer = window.setTimeout(
          () => {
            const frame = [...boardRef.current] as CellState[];
            if (catIndices.some((cat) => frame[cat] !== 2)) {
              clearSmartMarkTimers();
              return;
            }
            for (const cell of batch) frame[cell] = 1;
            boardRef.current = frame;
            setBoard(frame);
            const changes = batch.map((cell, offset) => ({
              idx: cell,
              delayMs: offset * stepMs,
            }));
            if (onCellsChange) onCellsChange(changes, 'paint', 'auto');
            else
              for (const { idx } of changes)
                onCellChange?.(idx, 'paint', 'auto');
            if (start + batch.length === smartMarks.length) {
              boardRef.current = finalBoard;
              setBoard(finalBoard);
              feedbackLocked.current = false;
              smartFinalRef.current = null;
              smartMarkTimersRef.current = [];
            }
          },
          28 + start * stepMs,
        );
      smartMarkTimersRef.current.push(timer);
    }
  };
  const placeCorrectCat = (idx: number, current: CellState[]) => {
    const firstFrame = [...current] as CellState[];
    firstFrame[idx] = 2;
    const finalBoard = autoMarksEnabled
      ? applySmartMarks(level, current, idx)
      : firstFrame;
    commitBoard(firstFrame);
    onCorrectCat?.(idx);
    haptic('cat');
    animateSmartMarks(firstFrame, finalBoard, [idx]);
  };
  const markCell = (idx: number) => {
    const current = boardRef.current;
    if (current[idx] === 2 || fixedCells.has(idx)) return;
    onFirstInteraction?.();
    const mode: DragMode = current[idx] === 1 ? 'erase' : 'paint',
      next = [...current] as CellState[];
    next[idx] = mode === 'erase' ? 0 : 1;
    commitBoard(next);
    onCellChange?.(idx, mode, 'tap');
    haptic(mode);
  };
  const flushPendingTap = () => {
    const tap = lastTap.current;
    if (!tap) return;
    clearPendingTap();
    if (!disabled && !feedbackLocked.current) markCell(tap.idx);
  };
  const keyboardMark = (idx: number) => {
    if (disabled || feedbackLocked.current || fixedCells.has(idx)) return;
    onBoardInteraction?.();
    flushPendingTap();
    markCell(idx);
  };
  const toggleCat = (idx: number) => {
    if (disabled || feedbackLocked.current) return;
    onBoardInteraction?.();
    if (lastTap.current?.idx === idx) clearPendingTap();
    else flushPendingTap();
    if (fixedCells.has(idx)) return;
    onFirstInteraction?.();
    const current = boardRef.current;
    if (current[idx] === 2) {
      const next = [...current] as CellState[];
      next[idx] = 0;
      commitBoard(next);
      onCatRemoved?.();
      haptic('remove');
    } else if (!isSolutionCell(idx)) {
      feedbackLocked.current = true;
      const restore = () => {
        feedbackLocked.current = false;
      };
      if (onMistake) onMistake(idx, restore);
      else restore();
    } else placeCorrectCat(idx, current);
  };
  const tapWindow = (type: string) =>
    type === 'touch' ? TOUCH_DOUBLE_TAP_MS : DOUBLE_TAP_MS;
  const handleTap = (idx: number, pointerType = 'mouse') => {
    if (disabled || feedbackLocked.current || fixedCells.has(idx)) return;
    const now = Date.now();
    const previous = lastTap.current;
    if (
      previous &&
      previous.idx === idx &&
      previous.pointerType === pointerType
    ) {
      // A second press inside the window reserves the pair until release.
      // Filter accidental contact bounce only on a touchscreen.
      if (pointerType === 'touch' && now - previous.time < 70) {
        clearPendingTap();
        return;
      }
      toggleCat(idx);
      return;
    }
    flushPendingTap();
    // Never put a speculative X in the DOM, undo stack or saved game.
    const timer = window.setTimeout(
      flushPendingTap,
      tapWindow(pointerType) + 1,
    );
    lastTap.current = { idx, time: now, timer, pointerType };
  };
  const applyDragCell = (idx: number) => {
    const drag = dragRef.current;
    if (!drag || drag.visited.has(idx) || fixedCells.has(idx)) return false;
    drag.visited.add(idx);
    const current = boardRef.current,
      sourceState: CellState = drag.mode === 'erase' ? 1 : 0,
      targetState: CellState = drag.mode === 'erase' ? 0 : 1;
    if (current[idx] !== sourceState) return false;
    if (!drag.historySaved) {
      setHistory((history) => [
        ...history.slice(-(HISTORY_LIMIT - 1)),
        drag.snapshot,
      ]);
      drag.historySaved = true;
      onFirstInteraction?.();
    }
    const next = [...current] as CellState[];
    next[idx] = targetState;
    boardRef.current = next;
    setBoard(next);
    onCellChange?.(idx, drag.mode, 'swipe');
    haptic(drag.mode);
    return true;
  };
  const pointerDown = (
    idx: number,
    clientX: number,
    clientY: number,
    pointerType = 'mouse',
  ) => {
    if (disabled || feedbackLocked.current) return;
    onBoardInteraction?.();
    const pending = lastTap.current;
    if (pending) {
      if (
        pending.idx === idx &&
        pending.pointerType === pointerType &&
        Date.now() - pending.time <= tapWindow(pointerType)
      ) {
        window.clearTimeout(pending.timer);
      } else flushPendingTap();
    }
    if (fixedCells.has(idx)) return;
    dragRef.current = {
      startIdx: idx,
      startX: clientX,
      startY: clientY,
      pointerType,
      moved: false,
      historySaved: false,
      mode: boardRef.current[idx] === 1 ? 'erase' : 'paint',
      visited: new Set(),
      snapshot: boardRef.current,
    };
  };
  const processPointerMove = (clientX: number, clientY: number) => {
    const drag = dragRef.current;
    if (!drag || disabled) return;
    const distance = Math.hypot(clientX - drag.startX, clientY - drag.startY),
      touchThreshold =
        level.size >= 9 ? TOUCH_DRAG_THRESHOLD_PX + 2 : TOUCH_DRAG_THRESHOLD_PX,
      dragThreshold =
        drag.pointerType === 'touch'
          ? Math.max(DRAG_THRESHOLD_PX, touchThreshold)
          : DRAG_THRESHOLD_PX;
    if (!drag.moved && distance < dragThreshold) return;
    if (!drag.moved) {
      drag.moved = true;
      clearPendingTap();
      applyDragCell(drag.startIdx);
    }
    const element = document.elementFromPoint(
        clientX,
        clientY,
      ) as HTMLElement | null,
      cell = element?.closest<HTMLElement>('[data-cell-index]'),
      rawIndex = cell?.dataset.cellIndex;
    if (rawIndex !== undefined) applyDragCell(Number(rawIndex));
  };
  const flushPendingPointerMove = () => {
    if (moveFrameRef.current !== null) {
      cancelAnimationFrame(moveFrameRef.current);
      moveFrameRef.current = null;
    }
    const pending = pendingMoveRef.current;
    pendingMoveRef.current = null;
    if (pending) processPointerMove(pending.x, pending.y);
  };
  const pointerMove = (clientX: number, clientY: number) => {
    if (!dragRef.current || disabled) return;
    pendingMoveRef.current = { x: clientX, y: clientY };
    if (moveFrameRef.current !== null) return;
    moveFrameRef.current = requestAnimationFrame(() => {
      moveFrameRef.current = null;
      const pending = pendingMoveRef.current;
      pendingMoveRef.current = null;
      if (pending) processPointerMove(pending.x, pending.y);
    });
  };
  const pointerEnd = () => {
    flushPendingPointerMove();
    const drag = dragRef.current;
    if (!drag) return;
    if (!drag.moved) handleTap(drag.startIdx, drag.pointerType);
    dragRef.current = null;
  };
  const resetInteraction = () => {
    if (moveFrameRef.current !== null)
      cancelAnimationFrame(moveFrameRef.current);
    moveFrameRef.current = null;
    pendingMoveRef.current = null;
    clearPendingTap();
    dragRef.current = null;
    const final = smartFinalRef.current;
    clearSmartMarkTimers();
    if (final) {
      boardRef.current = final;
      setBoard(final);
    }
  };
  const fillExistingSmartMarks = () => {
    if (disabled) return;
    flushPendingTap();
    // Finish an existing transaction before starting another one. If it already
    // covers every cat, leave its wave running and do not add an Undo entry.
    const current = smartFinalRef.current ?? boardRef.current;
    const cats = current.flatMap((value, idx) =>
      value === 2 && isSolutionCell(idx) ? [idx] : [],
    );
    const finalBoard = cats.reduce(
      (next, idx) => applySmartMarks(level, next, idx),
      current,
    );
    if (!finalBoard.some((value, idx) => value !== current[idx])) return;
    resetInteraction();
    setHistory((history) => [...history.slice(-(HISTORY_LIMIT - 1)), current]);
    onBoardInteraction?.();
    onFirstInteraction?.();
    animateSmartMarks(current, finalBoard, cats);
  };
  const pointerCancel = () => {
    const drag = dragRef.current;
    if (drag?.historySaved) {
      boardRef.current = drag.snapshot;
      setBoard(drag.snapshot);
      setHistory((current) => current.slice(0, -1));
    }
    resetInteraction();
  };
  const finishMouseDragOnLeave = () => {
    if (dragRef.current?.moved) pointerEnd();
  };
  return {
    handleTap,
    finishPendingMark: () => {
      if (!dragRef.current) flushPendingTap();
    },
    keyboardMark,
    toggleCat,
    pointerDown,
    pointerMove,
    pointerEnd,
    pointerCancel,
    finishMouseDragOnLeave,
    resetInteraction,
    fillExistingSmartMarks,
  };
}
