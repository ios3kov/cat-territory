import { NextLevelSlide } from './NextLevelSlide';
import { ScoreResult } from './ScoreResult';
import { LoadingTerritory } from './LoadingTerritory';
import {
  Cat,
  CircleHelp,
  Lightbulb,
  RotateCcw,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { playSound, readSoundEnabled, setSoundEnabled } from './audio';
import { readAutoMarksEnabled, writeAutoMarksEnabled } from './autoMarks';
import { CatProgress } from './CatProgress';
import { ContextPanel } from './ContextPanel';
import { GameBoard } from './GameBoard';
import type { RoomControl } from './room/RoomReveal';
import { haptic } from './haptics';
import { MistakeIndicator } from './MistakeIndicator';
import { getProgressionMeta } from './progression';
import { runWhenIdle } from './scheduler';
import { createInitialBoard, peekLevel } from './game';
import { storageGet, storageSet } from './storage';
import { useGameController } from './useGameController';
let gameDialogsPromise: Promise<typeof import('./GameDialogs')> | null = null;
const loadGameDialogs = () => (gameDialogsPromise ??= import('./GameDialogs'));
const RulesDialog = lazy(() =>
  loadGameDialogs().then((m) => ({ default: m.RulesDialog })),
);
const AchievementsDialog = lazy(() =>
  loadGameDialogs().then((m) => ({ default: m.AchievementsDialog })),
);
type CoachStep = 'tap' | 'cat' | 'done';
const COACH_KEY = 'cat-territory-gesture-coach-v3';
function readCoachStep(): CoachStep {
  const v = storageGet(COACH_KEY);
  if (v === 'tap' || v === 'cat') return v;
  return v ? 'done' : 'tap';
}
function App() {
  const [autoMarksEnabled, setAutoMarksEnabled] =
    useState(readAutoMarksEnabled);
  const game = useGameController(autoMarksEnabled);
  useEffect(
    () =>
      runWhenIdle(
        () => {
          void loadGameDialogs();
        },
        1200,
        700,
      ),
    [],
  );
  const [showRules, setShowRules] = useState(false),
    [showAchievements, setShowAchievements] = useState(false),
    [soundEnabled, setSoundEnabledState] = useState(readSoundEnabled),
    [rankPulse, setRankPulse] = useState(false),
    [handoffLevelIndex, setHandoffLevelIndex] = useState<number | null>(null),
    [coachStep, setCoachStep] = useState<CoachStep>(readCoachStep);
  const progression = getProgressionMeta(game.levelIndex),
    previousProgression = useRef({
      levelIndex: game.levelIndex,
      rank: progression.rank,
    });
  const hintCanReveal = Boolean(
    game.hintInfo && !game.hintRevealed && game.hintInfo.cell >= 0,
  );
  const hintCells = useMemo(() => {
    const hint = game.hintInfo;
    if (!hint) return undefined;
    const clue = hint.focus ?? [];
    return game.hintRevealed
      ? Array.from(new Set([...clue, ...hint.highlight]))
      : clue;
  }, [game.hintInfo, game.hintRevealed]);
  const solutionCells = useMemo(
    () =>
      new Set(
        game.level.solution.map((col, row) => row * game.level.size + col),
      ),
    [game.level],
  );
  const setCoach = (next: CoachStep) => {
    storageSet(COACH_KEY, next);
    setCoachStep(next);
  };
  useEffect(() => {
    if (game.levelIndex !== 0 || coachStep === 'done') return;
    const feedback = Object.values(game.cellFeedback);
    if (coachStep === 'tap' && feedback.some((e) => e.kind === 'paint'))
      setCoach('cat');
    else if (coachStep === 'cat' && game.correctCell !== null) setCoach('done');
  }, [coachStep, game.cellFeedback, game.correctCell, game.levelIndex]);
  useEffect(() => {
    const previous = previousProgression.current;
    if (previous.levelIndex === game.levelIndex) return;
    let rankTimer: number | null = null,
      moonTimer: number | null = null;
    const changed = previous.rank !== progression.rank;
    if (changed) {
      setRankPulse(true);
      playSound('rankUp');
      haptic('milestone');
      rankTimer = window.setTimeout(() => setRankPulse(false), 720);
    }
    if (progression.special)
      moonTimer = window.setTimeout(
        () => {
          playSound('moonRun');
          haptic('milestone');
        },
        changed ? 170 : 0,
      );
    previousProgression.current = {
      levelIndex: game.levelIndex,
      rank: progression.rank,
    };
    return () => {
      if (rankTimer !== null) clearTimeout(rankTimer);
      if (moonTimer !== null) clearTimeout(moonTimer);
    };
  }, [game.levelIndex, progression.rank, progression.special]);
  const coachCell =
    game.levelIndex === 0 && coachStep !== 'done'
      ? coachStep === 'cat'
        ? game.level.solution
            .map((col, row) => row * game.level.size + col)
            .find(
              (idx) =>
                !game.level.starterCats.includes(idx) && game.board[idx] !== 2,
            )
        : coachStep === 'tap'
          ? game.board.findIndex(
              (v, idx) =>
                v === 0 &&
                !solutionCells.has(idx) &&
                !game.level.starterCats.includes(idx),
            )
          : undefined
      : undefined;
  const coachLabel =
    coachStep === 'tap'
      ? 'Tap'
      : coachStep === 'cat'
        ? 'Double tap'
        : undefined;
  const coachText =
    coachStep === 'tap'
      ? 'Tap the outlined tile to draw an X. Tap again to erase.'
      : 'Double tap the outlined tile to place a cat.';
  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setSoundEnabledState(next);
    if (next) playSound('ui');
  };
  const toggleAutoMarks = () => {
    const next = !autoMarksEnabled;
    writeAutoMarksEnabled(next);
    setAutoMarksEnabled(next);
    if (next) game.gestures.fillExistingSmartMarks();
    playSound('ui');
  };
  const dialogOpener = useRef<HTMLButtonElement | null>(null);
  const open = (button: HTMLButtonElement, setter: (v: boolean) => void) => {
    dialogOpener.current = button;
    playSound('uiOpen');
    setter(true);
  };
  const close = (setter: (v: boolean) => void) => {
    playSound('uiClose');
    setter(false);
  };
  const blocking = showRules || showAchievements;
  // The trigger is available even if the player cancels during loading.
  // Wait until the game is no longer inert before returning focus.
  useLayoutEffect(() => {
    if (blocking) return;
    dialogOpener.current?.focus({ preventScroll: true });
    dialogOpener.current = null;
  }, [blocking]);
  const hintText = game.hintInfo
    ? game.hintRevealed
      ? game.hintInfo.reason
      : game.hintInfo.prompt
    : '';
  const hintTitle = !game.hintRevealed
    ? 'Hint'
    : game.hintInfo?.kind === 'place'
      ? 'Place a cat'
      : game.hintInfo?.kind === 'eliminate'
        ? (game.hintInfo.eliminate?.length ?? 0) > 1
          ? 'Mark the crosses'
          : 'Mark an X'
        : 'Check this';
  const achievementNotice = game.achievementToast;
  const previewLevel =
    game.won && game.completionReady ? peekLevel(game.levelIndex + 1) : null;
  const transitionPreview = useMemo(
    () =>
      previewLevel
        ? {
            level: previewLevel,
            board: createInitialBoard(previewLevel),
          }
        : null,
    [previewLevel],
  );
  const boardStageRef = useRef<HTMLDivElement>(null);
  const room = useRef<RoomControl | null>(null);
  const transitionPreviewReady = Boolean(transitionPreview);
  useLayoutEffect(() => {
    boardStageRef.current?.removeAttribute('data-room-exit');
  }, [game.levelIndex]);
  // Only Next level may uncover the next puzzle, even on a cold cache.
  const seekRoom = useCallback<RoomControl['seek']>((progress, follow) => {
    if (room.current) room.current.seek(progress, follow);
    else follow?.(progress);
  }, []);
  const currentLevelIndex = game.levelIndex;
  const nextLevel = game.nextLevel;
  const advanceLevel = useCallback(async () => {
    const target = currentLevelIndex + 1;
    const stage = boardStageRef.current;
    if (
      stage &&
      transitionPreviewReady &&
      room.current?.ready() &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      const reel = stage.querySelector<HTMLElement>(
        '.board-transition-new-layer .board-wrap',
      );
      stage.setAttribute('data-room-exit', '');
      // Commit only after the real next field completely covers the room.
      // If motion is turned off mid-roll the browser cancels the animation.
      const motion = reel
        ?.getAnimations()
        .find(
          (a) => a instanceof CSSAnimation && a.animationName === 'field-roll',
        );
      if (motion) await motion.finished.catch(() => undefined);
      if (boardStageRef.current !== stage) return;
    }
    setHandoffLevelIndex(transitionPreviewReady ? target : null);
    try {
      await nextLevel();
    } catch (error) {
      stage?.removeAttribute('data-room-exit');
      setHandoffLevelIndex(null);
      throw error;
    }
  }, [currentLevelIndex, nextLevel, transitionPreviewReady]);
  useEffect(() => {
    if (handoffLevelIndex !== game.levelIndex) return;
    const timer = window.setTimeout(() => setHandoffLevelIndex(null), 400);
    return () => window.clearTimeout(timer);
  }, [game.levelIndex, handoffLevelIndex]);
  const noop = () => {};
  return (
    <main className="app-shell">
      <section
        className="game-card"
        inert={blocking}
        aria-hidden={blocking || undefined}
      >
        <header className="topbar">
          <div className="brand">
            <Cat aria-hidden size={23} />
            Where Cats Nap
          </div>
          <div className="title-stack">
            <div aria-hidden className="hero" />
            <p className="eyebrow">Level {game.levelIndex + 1}</p>
            <div className="title-line">
              <h1
                className={
                  game.level.name.length > 14
                    ? 'long'
                    : game.level.name.length > 10
                      ? 'medium'
                      : ''
                }
              >
                {game.level.name}
              </h1>
              {progression.special && (
                <span
                  className={`difficulty-badge difficulty-${game.level.difficulty.toLowerCase()}`}
                >
                  {game.level.difficulty}
                </span>
              )}
            </div>
            <div className="subhead-row">
              {achievementNotice && game.won && !game.completionReady ? (
                <p className="chapter-label achievement-inline" role="status">
                  <span>New achievement</span>
                  <strong>{achievementNotice.title}</strong>
                </p>
              ) : game.completionReady && game.completionSummary ? (
                <ScoreResult summary={game.completionSummary} />
              ) : (
                <p
                  className={`chapter-label ${progression.special ? 'moon-run-label' : ''} ${rankPulse ? 'rank-up-label' : ''}`}
                >
                  Level {game.levelIndex + 1} · {game.level.size}×
                  {game.level.size} ·{' '}
                  {game.level.source === 'generated'
                    ? `${progression.special ? `Moon Run ${progression.run}` : `Run ${progression.run}: ${progression.runName}`} · ${progression.rank}`
                    : `Chapter ${game.level.chapter}`}
                </p>
              )}
            </div>
          </div>
          <div className="top-actions">
            <button
              className={`icon-button quiet-icon-button sound-button ${soundEnabled ? '' : 'sound-off'}`}
              onClick={toggleSound}
              aria-label={`Sound effects ${soundEnabled ? 'on' : 'off'}`}
            >
              {soundEnabled ? <Volume2 size={19} /> : <VolumeX size={19} />}
            </button>
            <button
              className={`icon-button quiet-icon-button achievement-button ${achievementNotice ? 'achievement-attention' : ''}`}
              onClick={(event) =>
                open(event.currentTarget, setShowAchievements)
              }
              aria-label={`Progress and achievements, ${game.achievementCount} unlocked${achievementNotice ? ', new achievement' : ''}`}
            >
              <Trophy size={19} />
              {achievementNotice && (
                <span className="achievement-gain" aria-hidden="true">
                  +1
                </span>
              )}
            </button>
            <button
              className="icon-button quiet-icon-button"
              onClick={(event) => open(event.currentTarget, setShowRules)}
              aria-label="How to play"
            >
              <CircleHelp size={19} />
            </button>
          </div>
        </header>
        <div className="meta-row">
          <div className="cat-progress-group">
            <span className="tally" aria-hidden="true">
              {game.catCount} <span>/ {game.level.size}</span>
            </span>
            <CatProgress board={game.board} level={game.level} />
          </div>
          <MistakeIndicator count={game.mistakes} />
        </div>
        <div ref={boardStageRef} className="board-stage">
          <div
            key={game.level.id}
            className="board-transition-layer board-transition-old-layer"
          >
            <GameBoard
              board={game.board}
              level={game.level}
              levelIndex={game.levelIndex}
              mistakeCell={game.mistakeCell}
              correctCell={game.correctCell}
              hintCells={hintCells}
              hintExcluded={
                game.hintRevealed ? game.hintInfo?.eliminate : undefined
              }
              hintTarget={
                game.hintInfo && game.hintRevealed
                  ? game.hintInfo.cell
                  : undefined
              }
              cellFeedback={game.cellFeedback}
              previewCell={game.gestures.previewCell}
              coachCell={coachCell === -1 ? undefined : coachCell}
              coachLabel={coachLabel}
              celebrateCats={game.won}
              roomControl={room}
              skipAssembly={
                game.resumed || handoffLevelIndex === game.levelIndex
              }
              restoredRoom={game.restoredRoom}
              onToggleCat={game.gestures.toggleCat}
              onKeyboardMark={game.gestures.keyboardMark}
              onPointerDown={game.gestures.pointerDown}
              onPointerMove={game.gestures.pointerMove}
              onPointerEnd={game.gestures.pointerEnd}
              onPointerCancel={game.gestures.pointerCancel}
              onMouseLeave={game.gestures.finishMouseDragOnLeave}
            />
          </div>
          {transitionPreview && (
            <div
              key={transitionPreview.level.id}
              className="board-transition-layer board-transition-new-layer"
              aria-hidden="true"
              inert
            >
              <GameBoard
                board={transitionPreview.board}
                level={transitionPreview.level}
                levelIndex={game.levelIndex + 1}
                preview
                skipAssembly
                onToggleCat={noop}
                onKeyboardMark={noop}
                onPointerDown={noop}
                onPointerMove={noop}
                onPointerEnd={noop}
                onPointerCancel={noop}
                onMouseLeave={noop}
              />
            </div>
          )}
        </div>
        <div className="context-slot">
          {!game.won && game.recoveryNotice ? (
            <ContextPanel
              tone="info"
              icon={<CircleHelp size={18} />}
              title="Saved game"
              text="An older save could not be matched. Its original copy is kept on this device."
            >
              <button
                className="hint-reveal-button"
                onClick={game.dismissRecoveryNotice}
              >
                Continue
              </button>
            </ContextPanel>
          ) : !game.won && game.mistakeNotice ? (
            <ContextPanel
              tone="error"
              icon={<X size={18} />}
              title={game.restartingFromMistakes ? 'Restarting' : 'Wrong cat'}
              text={game.mistakeNotice}
            />
          ) : !game.won && game.hintInfo ? (
            <ContextPanel
              tone="hint"
              icon={<Lightbulb size={18} />}
              title={hintTitle}
              text={hintText}
            >
              {hintCanReveal && (
                <button
                  className="hint-reveal-button"
                  aria-label="Show move"
                  onClick={game.hint}
                >
                  Show
                </button>
              )}
              <button
                className="hint-close-button"
                aria-label="Close hint"
                onClick={() => {
                  playSound('uiClose');
                  game.dismissHint();
                }}
              >
                <X size={17} />
              </button>
            </ContextPanel>
          ) : !game.won && game.levelIndex === 0 && coachStep !== 'done' ? (
            <ContextPanel
              tone="info"
              icon={<CircleHelp size={18} />}
              title={
                coachStep === 'tap'
                  ? '1 of 2 · Mark a tile'
                  : '2 of 2 · Find a cat'
              }
              text={coachText}
            >
              <button
                className="hint-close-button"
                aria-label="Skip introduction"
                onClick={() => setCoach('done')}
              >
                <X size={17} />
              </button>
            </ContextPanel>
          ) : (
            <div
              className={`action-dock ${game.won ? 'is-won' : ''} ${game.completionReady ? 'is-complete' : ''} ${handoffLevelIndex === game.levelIndex ? 'is-handoff' : ''}`}
            >
              <div
                className="action-row"
                inert={game.won}
                aria-hidden={game.won || undefined}
              >
                <button
                  className="undo-action"
                  onClick={game.undo}
                  disabled={
                    !game.history.length ||
                    game.won ||
                    game.restartingFromMistakes ||
                    game.mistakeCell !== null
                  }
                >
                  <Undo2 size={20} />
                  <span>Undo</span>
                </button>
                <button
                  className={`hint-action ${game.idleHelpVisible && !game.won ? 'hint-attention' : ''}`}
                  onClick={game.hint}
                  disabled={
                    game.won ||
                    game.restartingFromMistakes ||
                    game.mistakeCell !== null
                  }
                >
                  <Lightbulb size={20} />
                  <span>Hint</span>
                </button>
                <button
                  type="button"
                  className={`auto-x-action ${autoMarksEnabled ? 'auto-x-on' : 'auto-x-off'}`}
                  onClick={toggleAutoMarks}
                  aria-pressed={autoMarksEnabled}
                  aria-label={`Automatic X marks ${autoMarksEnabled ? 'on' : 'off'}`}
                  disabled={
                    game.won ||
                    game.restartingFromMistakes ||
                    game.mistakeCell !== null
                  }
                >
                  <span className="auto-toggle" aria-hidden="true" />
                  <span>Auto X</span>
                </button>
                <button
                  onClick={game.restart}
                  className={`restart-action ${game.restartArmed ? 'restart-armed' : ''}`}
                  disabled={
                    game.won ||
                    game.restartingFromMistakes ||
                    game.mistakeCell !== null
                  }
                >
                  <RotateCcw size={20} />
                  <span>{game.restartArmed ? 'Restart?' : 'Restart'}</span>
                </button>
              </div>
              {(game.won || handoffLevelIndex === game.levelIndex) && (
                <NextLevelSlide
                  restored={game.restoredRoom}
                  prepared={transitionPreviewReady}
                  ready={game.won && game.completionReady}
                  onNext={advanceLevel}
                  onProgress={seekRoom}
                  onCatchUp={() => room.current?.catchUp()}
                  onConfirmed={() => room.current?.playArrivals()}
                />
              )}
            </div>
          )}
        </div>
      </section>
      <Suspense
        fallback={
          <LoadingTerritory
            onCancel={
              showRules || showAchievements
                ? () => {
                    setShowRules(false);
                    setShowAchievements(false);
                  }
                : undefined
            }
          />
        }
      >
        {showRules && <RulesDialog onClose={() => close(setShowRules)} />}{' '}
        {showAchievements && (
          <AchievementsDialog onClose={() => close(setShowAchievements)} />
        )}{' '}
      </Suspense>
    </main>
  );
}
export default App;
