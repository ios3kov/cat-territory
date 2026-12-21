import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
type InputSource = 'touch' | 'tap' | 'swipe' | 'auto';
type DragState = {
  startIdx: number;
  startX: number;
  startY: number;
  pointerType: string;
  moved: boolean;
  historyBefore: CellState[][] | null;
  pointerId: number;
  grid: HTMLElement;
  lastCell: number | null;
  points: { x: number; y: number }[];
  mode: DragMode;
  visited: Set<number>;
  snapshot: CellState[];
};
type Options = {
  board: CellState[];
  history: CellState[][];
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
  history,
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
  // Feedback can precede recognition. Only a confirmed input mutates the board.
  const [previewCell, setPreviewCell] = useState<number | null>(null);
  const boardRef = useRef(board),
    historyRef = useRef(history),
    lastTap = useRef<{
      idx: number;
      time: number;
      timer: number;
      pointerType: string;
    } | null>(null),
    dragRef = useRef<DragState | null>(null),
    feedbackLocked = useRef(false),
    moveFrameRef = useRef<number | null>(null),
    smartMarkTimersRef = useRef<number[]>([]),
    smartFinalRef = useRef<CellState[] | null>(null);
  const endStroke = () => {
    const drag = dragRef.current;
    if (drag?.moved) delete drag.grid.dataset.swiping;
    dragRef.current = null;
  };
  const clearPendingTap = () => {
    const tap = lastTap.current;
    if (!tap) return;
    window.clearTimeout(tap.timer);
    if (tap.pointerType === 'touch') setPreviewCell(null);
    lastTap.current = null;
  };
  useLayoutEffect(() => {
    boardRef.current = board;
    historyRef.current = history;
  }, [board, history]);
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
      endStroke();
      clearPendingTap();
      clearSmartMarkTimers();
    },
    [],
  );
  const isSolutionCell = (idx: number) =>
    level.solution[Math.floor(idx / level.size)] === idx % level.size;
  // Finishing a pending tap and starting a swipe can share a React commit.
  const pushHistory = (previous: CellState[]) => {
    historyRef.current = [
      ...historyRef.current.slice(-(HISTORY_LIMIT - 1)),
      previous,
    ];
    setHistory(historyRef.current);
  };
  const commitBoard = (next: CellState[]) => {
    pushHistory(boardRef.current);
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
  const markCell = (idx: number, source: InputSource = 'tap') => {
    const current = boardRef.current;
    if (current[idx] === 2 || fixedCells.has(idx)) return;
    onFirstInteraction?.();
    const mode: DragMode = current[idx] === 1 ? 'erase' : 'paint',
      next = [...current] as CellState[];
    next[idx] = mode === 'erase' ? 0 : 1;
    commitBoard(next);
    onCellChange?.(idx, mode, source);
    haptic(mode);
  };
  const flushPendingTap = () => {
    const tap = lastTap.current;
    if (!tap) return;
    clearPendingTap();
    if (!disabled && !feedbackLocked.current)
      markCell(tap.idx, tap.pointerType === 'touch' ? 'touch' : 'tap');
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
    if (pointerType === 'touch' && boardRef.current[idx] !== 2)
      setPreviewCell(idx);
    const timer = window.setTimeout(
      flushPendingTap,
      tapWindow(pointerType) + 1,
    );
    lastTap.current = { idx, time: now, timer, pointerType };
  };
  const pointerDown = (idx: number, event: PointerEvent, grid: HTMLElement) => {
    if (disabled || feedbackLocked.current || dragRef.current) return;
    const { clientX, clientY, pointerType, pointerId } = event;
    onBoardInteraction?.();
    const pending = lastTap.current;
    if (pending) {
      if (
        pending.idx === idx &&
        pending.pointerType === pointerType &&
        Date.now() - pending.time <= tapWindow(pointerType)
      ) {
        window.clearTimeout(pending.timer);
        if (pointerType === 'touch') setPreviewCell(null);
      } else flushPendingTap();
    }
    if (fixedCells.has(idx)) return;
    dragRef.current = {
      startIdx: idx,
      startX: clientX,
      startY: clientY,
      pointerType,
      moved: false,
      historyBefore: null,
      pointerId,
      grid,
      lastCell: idx,
      points: [],
      mode: boardRef.current[idx] === 1 ? 'erase' : 'paint',
      visited: new Set(),
      snapshot: boardRef.current,
    };
  };
  const flushStroke = (drag: DragState) => {
    if (drag !== dragRef.current || disabled || !drag.points.length) return;
    const current = boardRef.current;
    const source = drag.mode === 'erase' ? 1 : 0;
    const changed: number[] = [];
    const visit = (idx: number) => {
      if (
        drag.visited.has(idx) ||
        fixedCells.has(idx) ||
        current[idx] !== source
      )
        return;
      drag.visited.add(idx);
      changed.push(idx);
    };
    const n = level.size;
    const threshold =
      drag.pointerType === 'touch'
        ? TOUCH_DRAG_THRESHOLD_PX + (n >= 9 ? 2 : 0)
        : DRAG_THRESHOLD_PX;
    for (const { x, y } of drag.points) {
      const hit = document.elementFromPoint(x, y);
      const inside = hit && drag.grid.contains(hit);
      if (!inside) drag.lastCell = null;
      if (!drag.moved) {
        if (Math.hypot(x - drag.startX, y - drag.startY) < threshold) continue;
        drag.moved = true;
        clearPendingTap();
        visit(drag.startIdx);
      }
      if (!inside) continue;
      const cell = hit.closest<HTMLElement>('[data-cell-index]');
      if (!cell) continue;
      const idx = Number(cell.dataset.cellIndex);
      const from = drag.lastCell;
      // Reconstruct only straight segments. A diagonal jump has no unique path.
      if (from !== null && from !== idx) {
        const step =
          Math.floor(from / n) === Math.floor(idx / n)
            ? 1
            : from % n === idx % n
              ? n
              : 0;
        if (step) {
          const delta = Math.sign(idx - from) * step;
          for (let i = from + delta; i !== idx; i += delta) visit(i);
        }
      }
      visit(idx);
      drag.lastCell = idx;
    }
    drag.points.length = 0;
    if (drag.moved && !drag.grid.hasAttribute('data-swiping'))
      drag.grid.dataset.swiping = 'true';
    if (!changed.length) return;
    if (!drag.historyBefore) {
      drag.historyBefore = historyRef.current;
      pushHistory(drag.snapshot);
      onFirstInteraction?.();
    }
    const next = [...current];
    for (const idx of changed) next[idx] = source === 1 ? 0 : 1;
    boardRef.current = next;
    setBoard(next);
    if (onCellsChange)
      onCellsChange(
        changed.map((idx) => ({ idx, delayMs: 0 })),
        drag.mode,
        'swipe',
      );
    else for (const idx of changed) onCellChange?.(idx, drag.mode, 'swipe');
    haptic(drag.mode);
  };
  const pointerMove = (event: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId || disabled) return;
    drag.points.push({ x: event.clientX, y: event.clientY });
    if (moveFrameRef.current !== null) return;
    moveFrameRef.current = requestAnimationFrame(() => {
      moveFrameRef.current = null;
      flushStroke(drag);
    });
  };
  const pointerEnd = (event?: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || (event && event.pointerId !== drag.pointerId)) return;
    if (moveFrameRef.current !== null)
      cancelAnimationFrame(moveFrameRef.current);
    moveFrameRef.current = null;
    // A busy browser can deliver a release without an intermediate move.
    if (
      event &&
      (drag.moved ||
        drag.points.length ||
        event.clientX !== drag.startX ||
        event.clientY !== drag.startY)
    )
      drag.points.push({ x: event.clientX, y: event.clientY });
    flushStroke(drag);
    endStroke();
    if (!drag.moved) handleTap(drag.startIdx, drag.pointerType);
  };
  const resetInteraction = () => {
    if (moveFrameRef.current !== null)
      cancelAnimationFrame(moveFrameRef.current);
    moveFrameRef.current = null;
    clearPendingTap();
    endStroke();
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
    pushHistory(current);
    onBoardInteraction?.();
    onFirstInteraction?.();
    animateSmartMarks(current, finalBoard, cats);
  };
  const pointerCancel = (event: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.historyBefore) {
      boardRef.current = drag.snapshot;
      setBoard(drag.snapshot);
      historyRef.current = drag.historyBefore;
      setHistory(drag.historyBefore);
    }
    resetInteraction();
  };
  const finishMouseDragOnLeave = () => {
    if (dragRef.current?.pointerType === 'mouse' && dragRef.current.moved)
      pointerEnd();
  };
  return {
    previewCell,
    cancelPreview: () => {
      const tap = lastTap.current;
      if (
        !tap ||
        tap.pointerType !== 'touch' ||
        boardRef.current[tap.idx] === 2 ||
        dragRef.current
      )
        return false;
      clearPendingTap();
      return true;
    },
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
