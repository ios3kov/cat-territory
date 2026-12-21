import { Cat, Eraser } from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { getCatOrder } from './catOrder';
import { puzzleCoats } from './room/accents';
import { RoomReveal, queueRoom, type RoomControl } from './room/RoomReveal';
import { getRegionColorMap, indexOf, type CellState, type Level } from './game';
import type { CellFeedbackMap } from './useCellFeedback';
import './attic/cat-idle.css';
type Props = {
  board: CellState[];
  level: Level;
  levelIndex: number;
  mistakeCell?: number | null;
  correctCell?: number | null;
  hintCells?: number[];
  hintTarget?: number;
  hintExcluded?: number[];
  cellFeedback?: CellFeedbackMap;
  previewCell?: number | null;
  coachCell?: number;
  coachLabel?: string;
  celebrateCats?: boolean;
  roomControl?: RefObject<RoomControl | null>;
  skipAssembly?: boolean;
  restoredRoom?: boolean;
  preview?: boolean;
  onToggleCat: (idx: number) => void;
  onKeyboardMark: (idx: number) => void;
  onPointerDown: (idx: number, event: PointerEvent, grid: HTMLElement) => void;
  onPointerMove: (event: PointerEvent) => void;
  onPointerEnd: (event: PointerEvent) => void;
  onPointerCancel: (event: PointerEvent) => void;
  onMouseLeave: () => void;
};
type CellStyle = CSSProperties & {
  '--hue': string;
  '--fiber': string;
  '--cat-delay'?: string;
  '--cat-idle-delay'?: string;
  '--cat-blink-delay'?: string;
  '--cat-tempo'?: string;
  '--feedback-delay'?: string;
};

// Coordinates in each 270 × 250 portrait. Use the fur colours either side
// of the eye. A smiling eye briefly opens, a round one briefly closes.
type Eye = [x: number, y: number, brow: string, cheek: string, smiling?: true];
const eyes: [Eye, Eye][] = [
  [
    [97, 150, '#f5a045', '#f9be83', true],
    [207, 141, '#ffba69', '#ffd1a0', true],
  ],
  [
    [94, 142, '#392723', '#f3c7ab'],
    [206, 135, '#46322d', '#f8d5bd'],
  ],
  [
    [86, 143, '#f7d4ae', '#ffc7a3', true],
    [200, 137, '#fad7b5', '#ffd5af', true],
  ],
  [
    [84, 138, '#a78e85', '#edd0bd'],
    [192, 138, '#ad938d', '#f5d4c3'],
  ],
  [
    [83, 142, '#f2cba7', '#fbd9bc'],
    [194, 139, '#f6cdad', '#ffd6b4', true],
  ],
  [
    [91, 142, '#694334', '#774532'],
    [203, 137, '#734631', '#86523a'],
  ],
  [
    [91, 142, '#e2883a', '#ffd1a4'],
    [204, 136, '#f4a357', '#ffdfbd'],
  ],
  [
    [83, 144, '#302425', '#392928', true],
    [202, 135, '#322324', '#372625', true],
  ],
  [
    [80, 141, '#867572', '#e6c8bd'],
    [191, 140, '#f3d6bc', '#fbd9bd'],
  ],
  [
    [79, 141, '#cd8c5f', '#ffcca1', true],
    [194, 139, '#cd9069', '#fed3b1', true],
  ],
];

const CatExpression = memo(function CatExpression({ coat }: { coat: number }) {
  const pair = eyes[coat];
  return (
    <span
      className="cat-muzzle"
      style={
        { '--center': `${(pair[0][0] + pair[1][0]) / 5.4}%` } as CSSProperties
      }
    >
      {pair.map(([x, y, brow, cheek, smiling], i) => (
        <span
          key={i}
          className={smiling ? 'cat-lid cat-peek' : 'cat-lid'}
          style={{
            left: `${(x - 35) / 2.7}%`,
            top: `${(y - 35) / 2.5}%`,
            backgroundImage: `linear-gradient(${brow} 26%, ${cheek} 91%)`,
          }}
        />
      ))}
    </span>
  );
});

const classes = (...values: Array<string | false | null | undefined>) =>
  values.filter(Boolean).join(' ');

function cellAriaLabel({
  rowIndex,
  colIndex,
  region,
  value,
  starter,
  excluded,
  hintTarget,
  hintCell,
}: {
  rowIndex: number;
  colIndex: number;
  region: number;
  value: CellState;
  starter: boolean;
  excluded: boolean;
  hintTarget: boolean;
  hintCell: boolean;
}) {
  const state = value === 2 ? 'cat' : value === 1 ? 'marked X' : 'empty';
  const hint = excluded
    ? ', hint: mark X'
    : hintTarget
      ? value === 0
        ? ', hint target, place a cat'
        : ', hint target, clear this spot'
      : hintCell
        ? ', hint clue'
        : '';
  return `Row ${rowIndex + 1}, column ${colIndex + 1}, territory ${region + 1}, ${state}${starter ? ', starter cat' : ''}${hint}`;
}
// One pair of stitches for manual marks, Auto X, erase ghosts and hints.
// Keep the same path length so the two strokes draw at the same speed.
const stitches = [
  ['one', 'M5.6 5.2 Q12.6 11.1 18.7 18.6'],
  ['two', 'M18.6 5.5 Q10.8 11.8 5.3 18.5'],
] as const;
// After the drawing animation, share one vector image across all marked
// cells. Keep the same paths, edges and highlights as the moving strokes.
const finishedStitch =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke-linecap="round">' +
      stitches
        .map(
          ([, d]) =>
            `<path d="${d}" transform="translate(0 .8)" stroke="#461f0e" stroke-width="4.6" stroke-opacity=".78"/>` +
            `<path d="${d}" stroke="#774127" stroke-width="3.9"/>` +
            `<path d="${d}" transform="translate(0 -.85)" stroke="#ffc987" stroke-width="1.15" stroke-opacity=".54"/>`,
        )
        .join('') +
      '</svg>',
  );
function MarkX({
  drawn = false,
  swipe = false,
  erase = false,
  hint = false,
}: {
  drawn?: boolean;
  swipe?: boolean;
  erase?: boolean;
  hint?: boolean;
}) {
  if (!drawn && !hint && !erase)
    return (
      <img className="mark-x" alt="" draggable={false} src={finishedStitch} />
    );
  return (
    <svg
      className={
        hint
          ? 'hint-stitch'
          : `mark-x ${drawn ? 'mark-x-drawn' : ''} ${swipe ? 'mark-x-swipe' : ''} ${erase ? 'erase-ghost' : ''}`
      }
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      {stitches.map(([name, d]) => (
        <g key={name} className={`mark-x-stroke mark-x-stroke-${name}`}>
          <path
            d={d}
            pathLength={20}
            className="stitch-edge"
            transform="translate(0 .8)"
          />
          <path d={d} pathLength={20} />
          <path
            d={d}
            pathLength={20}
            className="stitch-light"
            transform="translate(0 -.85)"
          />
        </g>
      ))}
    </svg>
  );
}

type CellProps = Pick<
  Props,
  'onPointerDown' | 'onToggleCat' | 'onKeyboardMark' | 'coachLabel' | 'preview'
> & {
  idx: number;
  size: number;
  region: number;
  color: string;
  value: CellState;
  coat: number;
  starter: boolean;
  feedback?: CellFeedbackMap[number];
  pendingTap: boolean;
  order?: number;
  personality: number;
  excluded: boolean;
  hinted: boolean;
  targeted: boolean;
  coached: boolean;
  mistake: boolean;
  correct: boolean;
  focused: boolean;
  setFocusIndex: (index: number) => void;
  moveFocus: (index: number, step: number) => number;
};

// Keep untouched buttons and stitches out of swipe and auto-mark updates.
const BoardCell = memo(function BoardCell({
  idx,
  size,
  region,
  color,
  value,
  coat,
  starter,
  feedback,
  pendingTap,
  order,
  personality,
  excluded,
  hinted,
  targeted,
  coached,
  mistake,
  correct,
  focused,
  setFocusIndex,
  moveFocus,
  coachLabel,
  preview,
  onPointerDown,
  onToggleCat,
  onKeyboardMark,
}: CellProps) {
  const rowIndex = Math.floor(idx / size),
    colIndex = idx % size,
    celebrating = order !== undefined;
  const style: CellStyle = {
    backgroundColor: color,
    '--hue': color,
    '--fiber': `${(idx * 31) % 100}% ${(idx * 59) % 100}%`,
  };
  if (celebrating) style['--cat-delay'] = `${order * 34}ms`;
  if (feedback?.delayMs) style['--feedback-delay'] = `${feedback.delayMs}ms`;
  if (value === 2) {
    style['--cat-idle-delay'] = `${-((idx * 0.71) % 8)}s`;
    style['--cat-blink-delay'] = `${-((idx * 0.43) % 6)}s`;
    style['--cat-tempo'] = `${coat * 137}ms`;
  }
  const contents = (
    <>
      {(excluded || targeted) && (
        <span className="move-marker" aria-hidden="true">
          {excluded ? <MarkX hint /> : value === 0 ? <Cat /> : <Eraser />}
        </span>
      )}
      {pendingTap && value === 0 && (
        <img
          className="tap-preview"
          alt=""
          draggable={false}
          src={finishedStitch}
        />
      )}
      {value === 1 && (
        <MarkX
          drawn={feedback?.kind === 'paint' || feedback?.kind === 'swipe-paint'}
          swipe={feedback?.kind === 'swipe-paint'}
        />
      )}{' '}
      {value === 0 &&
        !pendingTap &&
        (feedback?.kind === 'erase' || feedback?.kind === 'swipe-erase') && (
          <MarkX
            key={`erase-${feedback.token}`}
            erase
            swipe={feedback.kind === 'swipe-erase'}
          />
        )}{' '}
      {value === 2 && (
        <span
          data-coat={coat}
          aria-hidden="true"
          className={`cat-face live-cat cat-personality-${personality} ${celebrating ? 'celebrating-cat' : ''}`}
        >
          <span className="cat-head-turn">
            <span className="cat-idle-body">
              {!celebrating && !preview && !mistake && (
                <CatExpression coat={coat} />
              )}
            </span>
          </span>
        </span>
      )}{' '}
      {coached && value !== 2 && coachLabel && (
        <span className="gesture-coach" aria-hidden="true">
          {coachLabel}
        </span>
      )}
    </>
  );
  return (
    <button
      className={classes(
        'cell',
        pendingTap && value === 1 && 'tap-erase',
        starter && 'starter',
        mistake && 'mistake-cell',
        correct && 'correct-cell',
        hinted && 'hint-cell',
        targeted && 'hint-target',
        excluded && 'hint-excluded',
        coached && 'gesture-coach-cell',
        feedback && `feedback-${feedback.kind}`,
        feedback && `feedback-phase-${feedback.token % 2}`,
        celebrating && 'win-sequence',
      )}
      type="button"
      role="gridcell"
      aria-rowindex={rowIndex + 1}
      aria-colindex={colIndex + 1}
      tabIndex={!starter && focused ? 0 : -1}
      disabled={starter}
      aria-label={cellAriaLabel({
        rowIndex,
        colIndex,
        region,
        value,
        starter,
        excluded,
        hintTarget: targeted,
        hintCell: hinted,
      })}
      data-cell-index={idx}
      data-region={region}
      onFocus={() => setFocusIndex(idx)}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (starter) return;
        const grid = e.currentTarget.closest<HTMLElement>('[role="grid"]');
        if (!grid) return;
        onPointerDown(idx, e.nativeEvent, grid);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* Pointer capture may be unavailable after a cancelled pointer event. */
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!starter) onToggleCat(idx);
      }}
      onKeyDown={(e) => {
        let target = idx;
        if (e.key.startsWith('Arrow')) e.preventDefault();
        if (e.key === 'ArrowLeft' && colIndex > 0) target = moveFocus(idx, -1);
        else if (e.key === 'ArrowRight' && colIndex < size - 1)
          target = moveFocus(idx, 1);
        else if (e.key === 'ArrowUp' && rowIndex > 0)
          target = moveFocus(idx, -size);
        else if (e.key === 'ArrowDown' && rowIndex < size - 1)
          target = moveFocus(idx, size);
        if (target !== idx) {
          e.preventDefault();
          setFocusIndex(target);
          e.currentTarget
            .closest('[role="grid"]')
            ?.querySelector<HTMLButtonElement>(`[data-cell-index="${target}"]`)
            ?.focus();
          return;
        }
        if ((e.key === 'Enter' || e.key === ' ') && !starter) {
          e.preventDefault();
          onKeyboardMark(idx);
        } else if (e.key.toLowerCase() === 'c' && !starter) {
          e.preventDefault();
          onToggleCat(idx);
        }
      }}
      onClick={(e) => {
        e.preventDefault();
        if (e.detail === 0 && !starter) onKeyboardMark(idx);
      }}
      style={style}
    >
      {contents}
    </button>
  );
});

function GameBoardView({
  board,
  level,
  levelIndex,
  mistakeCell,
  correctCell,
  hintCells = [],
  hintTarget,
  hintExcluded = [],
  cellFeedback = {},
  previewCell,
  coachCell,
  coachLabel,
  celebrateCats = false,
  roomControl,
  skipAssembly = false,
  restoredRoom = false,
  preview,
  onToggleCat,
  onKeyboardMark,
  onPointerDown,
  onPointerMove,
  onPointerEnd,
  onPointerCancel,
  onMouseLeave,
}: Props) {
  const starterCats = useMemo(
    () => new Set(level.starterCats),
    [level.starterCats],
  );
  const hintCellSet = useMemo(() => new Set(hintCells), [hintCells]);
  const excludedSet = useMemo(() => new Set(hintExcluded), [hintExcluded]);
  const regionColors = useMemo(
    () => getRegionColorMap(level.regions),
    [level.regions],
  );
  const size = level.size;
  useEffect(queueRoom, []);
  const [focusIndex, setFocusIndex] = useState(
    () =>
      Array.from({ length: size * size }, (_, i) => i).find(
        (i) => !starterCats.has(i),
      ) ?? 0,
  );
  const catPersonalities = useMemo(
    () =>
      new Map(
        getCatOrder(board).map((idx, ordinal) => [idx, ordinal % 4] as const),
      ),
    [board],
  );
  const coats = useMemo(
    () => puzzleCoats(levelIndex, size),
    [levelIndex, size],
  );
  const catOrder = useMemo(() => {
    if (!celebrateCats) return new Map<number, number>();
    const order = new Map<number, number>();
    let ordinal = 0;
    board.forEach((value, idx) => {
      if (value === 2) order.set(idx, ordinal++);
    });
    return order;
  }, [board, celebrateCats]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [assembling, setAssembling] = useState(!skipAssembly);
  const rollColors = useMemo(() => {
    const colors = level.regions[size - 1].map(
      (id, i) =>
        regionColors[id] +
        ' ' +
        (i * 100) / size +
        '% ' +
        ((i + 1) * 100) / size +
        '%',
    );
    return {
      '--roll-colors': 'linear-gradient(90deg,' + colors.join(',') + ')',
      '--columns': size,
    } as CSSProperties;
  }, [size, regionColors, level.regions]);
  const skipAssemblyRef = useRef(skipAssembly);
  skipAssemblyRef.current = skipAssembly;
  useLayoutEffect(() => {
    setFocusIndex(
      Array.from({ length: size * size }, (_, i) => i).find(
        (i) => !starterCats.has(i),
      ) ?? 0,
    );
    if (
      skipAssemblyRef.current ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setAssembling(false);
      return;
    }
    setAssembling(true);
    // Let the browser rasterize the field and its painted faces before
    // starting the clock, even when the very first paint is expensive.
    const wrap = wrapRef.current!;
    wrap.dataset.priming = '';
    // A suspended frame clock must never strand the input behind a cover.
    const timer = window.setTimeout(() => setAssembling(false), 950);
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        delete wrap.dataset.priming;
      });
    });
    return () => {
      delete wrap.dataset.priming;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [level.id, size, starterCats]);
  const moveFocus = useCallback(
    (start: number, step: number) => {
      let target = start + step;
      while (target >= 0 && target < size * size && starterCats.has(target))
        target += step;
      return target >= 0 &&
        target < size * size &&
        (Math.abs(step) !== 1 ||
          Math.floor(target / size) === Math.floor(start / size))
        ? target
        : start;
    },
    [size, starterCats],
  );
  return (
    <div
      ref={wrapRef}
      className={classes('board-wrap', assembling && 'unrolling')}
      data-restored-room={restoredRoom || undefined}
      style={rollColors}
      onAnimationEnd={(e) => {
        if (e.animationName === 'field-roll') setAssembling(false);
      }}
    >
      <div
        className={classes(
          'board',
          hintCellSet.size > 0 && 'board-hint',
          `board-size-${size}`,
          assembling && 'board-assembling',
          (correctCell != null ||
            mistakeCell != null ||
            hintCells.length > 0 ||
            coachCell != null ||
            celebrateCats) &&
            'board-attention',
        )}
        key={level.id}
        role="grid"
        aria-rowcount={size}
        aria-colcount={size}
        aria-label={`Puzzle level ${levelIndex + 1}, ${size} by ${size}. Tap marks X. Double tap places a cat. Swipe marks several X tiles.`}
        style={{
          gridTemplateColumns: `repeat(${size}, 1fr)`,
          gridTemplateRows: `repeat(${size}, 1fr)`,
        }}
        onFocusCapture={() => setAssembling(false)}
        onPointerDownCapture={() => setAssembling(false)}
        onKeyDownCapture={() => setAssembling(false)}
        onPointerMove={(e) => onPointerMove(e.nativeEvent)}
        onPointerUp={(e) => onPointerEnd(e.nativeEvent)}
        onPointerCancel={(e) => onPointerCancel(e.nativeEvent)}
        onLostPointerCapture={(e) => onPointerCancel(e.nativeEvent)}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') onMouseLeave();
        }}
      >
        {level.regions.map((row, rowIndex) => (
          <div role="row" key={rowIndex} style={{ display: 'contents' }}>
            {row.map((region, colIndex) => {
              const idx = indexOf(rowIndex, colIndex, size);
              const mistake = mistakeCell === idx;
              return (
                <BoardCell
                  key={idx}
                  idx={idx}
                  size={size}
                  region={region}
                  color={regionColors[region]}
                  value={mistake ? 2 : board[idx]}
                  coat={coats[rowIndex] ?? 0}
                  starter={starterCats.has(idx)}
                  feedback={cellFeedback[idx]}
                  pendingTap={previewCell === idx}
                  order={catOrder.get(idx)}
                  personality={catPersonalities.get(idx) ?? idx % 4}
                  excluded={excludedSet.has(idx)}
                  hinted={hintCellSet.has(idx)}
                  targeted={hintTarget === idx}
                  coached={coachCell === idx}
                  mistake={mistake}
                  correct={correctCell === idx}
                  focused={idx === focusIndex}
                  setFocusIndex={setFocusIndex}
                  moveFocus={moveFocus}
                  coachLabel={coachCell === idx ? coachLabel : undefined}
                  preview={preview}
                  onPointerDown={onPointerDown}
                  onToggleCat={onToggleCat}
                  onKeyboardMark={onKeyboardMark}
                />
              );
            })}
          </div>
        ))}
      </div>
      {celebrateCats && (
        <RoomReveal
          restored={restoredRoom}
          key={`room-${level.id}`}
          control={roomControl}
          level={level}
          levelIndex={levelIndex}
          board={board}
        />
      )}
      {assembling && (
        <div className="field-cover" aria-hidden="true">
          <div className="field-curl" />
        </div>
      )}
      {preview && <div className="field-curl" aria-hidden="true" />}
    </div>
  );
}
const MemoBoard = memo(GameBoardView);
export function GameBoard(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const handlers = useMemo(
    () => ({
      onToggleCat: (i: number) => latest.current.onToggleCat(i),
      onKeyboardMark: (i: number) => latest.current.onKeyboardMark(i),
      onPointerDown: (i: number, e: PointerEvent, grid: HTMLElement) =>
        latest.current.onPointerDown(i, e, grid),
      onPointerMove: (e: PointerEvent) => latest.current.onPointerMove(e),
      onPointerEnd: (e: PointerEvent) => latest.current.onPointerEnd(e),
      onPointerCancel: (e: PointerEvent) => latest.current.onPointerCancel(e),
      onMouseLeave: () => latest.current.onMouseLeave(),
    }),
    [],
  );
  return <MemoBoard {...props} {...handlers} />;
}
