import { AchievementIcon } from './AchievementIcon';
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  X,
  Trophy,
  Timer,
} from 'lucide-react';
import { playSound } from './audio';
import {
  getAchievementSnapshot,
  getPlayerRank,
  getPlayerStats,
  type PlayerStats,
} from './achievements';
import { formatTime } from './game';
import { FIRST_TEN_BY_TEN_INDEX } from './infiniteLevels';
import { BEFORE_GAME_RELEASE_EVENT, hasGameOwnership } from './gameOwnership';
import { inspectTransferCode, makeTransferCode } from './playerTransfer';
type RulesProps = { onClose: () => void };
type AchievementsProps = { onClose: () => void };
export function trapTabKey(
  event: KeyboardEvent<HTMLElement>,
  root: HTMLElement | null,
) {
  if (event.key !== 'Tab' || !root) return;
  const focusable = Array.from(
    root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), summary, [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  );
  if (focusable.length === 0) {
    event.preventDefault();
    root.focus();
    return;
  }
  const first = focusable[0],
    last = focusable[focusable.length - 1];
  if (!root.contains(document.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
function useDialogFocus(onClose: () => void) {
  const dialogRef = useRef<HTMLElement>(null),
    closeRef = useRef<HTMLButtonElement>(null);
  // Escape bubbles from the focused control. Focus it before the first paint.
  useLayoutEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    trapTabKey(event, dialogRef.current);
  };
  return { dialogRef, closeRef, onKeyDown };
}
function RuleSample({ pattern }: { pattern: string }) {
  return (
    <span className="rule-sample" aria-hidden="true">
      {Array.from(pattern, (symbol, index) => (
        <i key={index} data-tile={symbol} />
      ))}
    </span>
  );
}

function ExportProgress({
  onClose,
  onBack,
}: RulesProps & { onBack: () => void }) {
  const dialog = useDialogFocus(onBack);
  const [result, setResult] = useState<
    | { status: 'idle' | 'saving' | 'error' }
    | { status: 'copied'; level: number }
    | { status: 'manual'; level: number; code: string }
  >({ status: 'idle' });
  const manual = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (result.status === 'manual') {
      manual.current?.focus();
      manual.current?.select();
    }
  }, [result]);

  async function copyProgress() {
    if (result.status === 'saving') return;
    // Capture a committed board even before the normal autosave delay.
    const flush = new Event(BEFORE_GAME_RELEASE_EVENT, { cancelable: true });
    if (!hasGameOwnership() || !window.dispatchEvent(flush)) {
      setResult({ status: 'error' });
      return;
    }
    try {
      const code = makeTransferCode();
      const { level } = inspectTransferCode(code);
      setResult({ status: 'saving' });
      try {
        await navigator.clipboard.writeText(code);
        setResult({ status: 'copied', level });
      } catch {
        setResult({ status: 'manual', level, code });
      }
    } catch {
      setResult({ status: 'error' });
    }
  }

  return (
    <div className="overlay" role="presentation" onClick={onClose}>
      <section
        ref={dialog.dialogRef}
        className="modal system-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={dialog.onKeyDown}
      >
        <button
          ref={dialog.closeRef}
          className="close-button"
          type="button"
          onClick={onClose}
          aria-label="Close transfer"
        >
          <X size={21} />
        </button>
        <div className="modal-heading">
          <p className="eyebrow">Telegram</p>
          <h2 id="export-title">Transfer progress</h2>
        </div>
        <div className="dialog-scroll export-progress">
          <p>
            Bring your board, records and achievements to Telegram. Your save
            stays here too.
          </p>
          <p>Keep this one-time code private. It expires in 30&nbsp;minutes.</p>
          <button
            className="primary-button"
            type="button"
            aria-disabled={result.status === 'saving'}
            onClick={(event) => {
              // WebKit can leave keyboard focus outside the dialog after a tap.
              event.currentTarget.focus({ preventScroll: true });
              void copyProgress();
            }}
          >
            {result.status === 'saving' ? 'Copying…' : 'Copy transfer code'}
          </button>
          <div role="status">
            {result.status === 'error' &&
              'Couldn’t save this board. Check browser storage and try again.'}
            {result.status === 'copied' && (
              <strong>Level {result.level} · Code copied</strong>
            )}
            {result.status === 'manual' && (
              <strong>Level {result.level} · Copy the whole code below</strong>
            )}
          </div>
          {result.status === 'manual' && (
            <input
              ref={manual}
              readOnly
              autoComplete="off"
              spellCheck={false}
              value={result.code}
              aria-label="Transfer code"
              onClick={(event) => event.currentTarget.select()}
            />
          )}
          {(result.status === 'copied' || result.status === 'manual') && (
            <>
              <p>
                Paste it in <strong>Rules → Transfer progress</strong>.
              </p>
              <a
                href="https://t.me/WhereCatsNapBot?startapp&mode=fullscreen"
                target="_blank"
                rel="noopener noreferrer"
              >
                Open Telegram <ChevronRight size={17} aria-hidden="true" />
              </a>
            </>
          )}
        </div>
        <button
          className="disclosure-button export-back"
          type="button"
          onClick={onBack}
        >
          <ChevronLeft size={17} aria-hidden="true" /> Back to rules
        </button>
      </section>
    </div>
  );
}

export function RulesDialog({ onClose }: RulesProps) {
  const dialog = useDialogFocus(onClose);
  const [showMore, setShowMore] = useState(false);
  const [exporting, setExporting] = useState(false);
  const transfer = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useLayoutEffect(() => {
    if (!exporting && returning.current) {
      transfer.current?.focus();
      returning.current = false;
    }
  }, [exporting]);
  if (exporting)
    return (
      <ExportProgress
        onClose={onClose}
        onBack={() => {
          returning.current = true;
          setExporting(false);
        }}
      />
    );
  return (
    <div className="overlay" role="presentation" onClick={onClose}>
      <section
        ref={dialog.dialogRef}
        className="modal rules-modal system-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rules-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={dialog.onKeyDown}
      >
        <button
          ref={dialog.closeRef}
          className="close-button"
          type="button"
          onClick={onClose}
          aria-label="Close rules"
        >
          <X size={21} />
        </button>
        <div className="modal-heading">
          <p className="eyebrow">How to play</p>
          <h2 id="rules-title">Give every cat its own territory.</h2>
        </div>
        <div
          className="dialog-scroll"
          role="region"
          aria-label="Rules"
          tabIndex={0}
        >
          <div className="rules-core">
            <div>
              <RuleSample pattern="x" />
              <div>
                <strong>Tap</strong>
                <span>Mark or erase an X.</span>
              </div>
            </div>
            <div>
              <RuleSample pattern="c" />
              <div>
                <strong>Double tap</strong>
                <span>Place or remove a cat.</span>
              </div>
            </div>
            <div>
              <RuleSample pattern="xcx" />
              <div>
                <strong>One each</strong>
                <span>
                  Place one cat in each row, column and colored territory.
                </span>
              </div>
            </div>
            <div>
              <RuleSample pattern="cxxx" />
              <div>
                <strong>Keep apart</strong>
                <span>Cats cannot touch, even diagonally.</span>
              </div>
            </div>
          </div>
          <button
            className="disclosure-button"
            type="button"
            aria-expanded={showMore}
            onClick={() => {
              playSound('ui');
              setShowMore((v) => !v);
            }}
          >
            {showMore ? 'Hide details' : 'More rules'}{' '}
            <ChevronRight
              className={showMore ? 'disclosure-open' : ''}
              size={17}
            />
          </button>
          {showMore && (
            <div className="rules-more">
              <p>
                <strong>Swipe</strong> Start on an empty tile to draw crosses.
                Start on a cross to erase them.
              </p>
              <p>
                <strong>Smart marks:</strong> Turn on Auto X to mark tiles a new
                cat rules out.
              </p>
              <p>
                <strong>Three mistakes</strong> Only a misplaced cat counts. The
                third mistake restarts the level.
              </p>
              <p>
                <strong>Score</strong> Larger boards and faster solves earn more
                points. Mistakes and hints reduce your bonuses.
              </p>
              <p>
                <strong>Perfect</strong> Finish without mistakes or hints.
              </p>
              <p>
                <strong>Territory Runs</strong> Each run lasts ten levels.
                Boards grow to 10×10.
              </p>
              <p>
                <strong>Keyboard</strong> Move with the arrow keys. Press Space
                or Enter for an X and C for a cat.
              </p>
            </div>
          )}
          <button
            ref={transfer}
            className="disclosure-button export-entry"
            type="button"
            onClick={() => setExporting(true)}
          >
            Transfer to Telegram <ChevronRight size={17} aria-hidden="true" />
          </button>
        </div>
        <button
          className="primary-button modal-primary attic-action"
          type="button"
          onClick={onClose}
        >
          Got it
        </button>
      </section>
    </div>
  );
}
function Records({ stats }: { stats: PlayerStats }) {
  const times = Object.entries(stats.bestBySize);
  return (
    <details className="records">
      <summary>
        <Timer size={18} aria-hidden="true" />
        Personal records
        <ChevronRight size={18} aria-hidden="true" />
      </summary>
      <dl>
        <div>
          <dt>Best streak without mistakes</dt>
          <dd>{stats.bestFlawlessStreak}</dd>
        </div>
        {stats.tenByTen > 0 && (
          <div>
            <dt>10×10 levels completed</dt>
            <dd>{stats.tenByTen}</dd>
          </div>
        )}
        {stats.apexRuns > 0 && (
          <div>
            <dt>Perfect 10×10 levels</dt>
            <dd>{stats.apexRuns}</dd>
          </div>
        )}
        {times.map(([size, time]) => (
          <div key={size}>
            <dt>
              Fastest {size}×{size}
            </dt>
            <dd>{formatTime(time)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
export function AchievementsDialog({ onClose }: AchievementsProps) {
  const dialog = useDialogFocus(onClose);
  const [view, setView] = useState<'overview' | 'all'>('overview');
  const previousViewRef = useRef(view),
    backRef = useRef<HTMLButtonElement>(null),
    allRef = useRef<HTMLButtonElement>(null);
  // Use the same order for the suggested goal, medal strip and full list.
  // Keep the in-game order of simultaneous award announcements unchanged.
  const order = ['first', 'clean', 'instinct', 'ten', 'big-cat', 'apex'];
  const achievements = getAchievementSnapshot().sort(
      (a, b) => order.indexOf(a.id) - order.indexOf(b.id),
    ),
    stats = getPlayerStats(),
    rank = getPlayerRank(stats.completed),
    unlockedCount = achievements.filter((i) => i.unlocked).length;
  const goal = achievements.find((item) => !item.unlocked);
  const sameMilestone = goal?.id === 'ten' && goal.title === rank.next?.title;
  const goalDescription =
    goal?.id === 'big-cat' && stats.completed < FIRST_TEN_BY_TEN_INDEX
      ? `Complete level ${FIRST_TEN_BY_TEN_INDEX + 1}, the first 10×10 puzzle.`
      : goal?.description;
  const rankMessage = rank.next
    ? `${rank.next.remaining} level${rank.next.remaining === 1 ? '' : 's'} to ${rank.next.title}`
    : 'Highest rank reached';
  function changeView(next: typeof view) {
    playSound('ui');
    setView(next);
  }
  useLayoutEffect(() => {
    const previous = previousViewRef.current;
    if (previous === view) return;
    if (view === 'all') backRef.current?.focus();
    else allRef.current?.focus();
    previousViewRef.current = view;
  }, [view]);
  return (
    <div className="overlay" role="presentation" onClick={onClose}>
      <section
        ref={dialog.dialogRef}
        className={`modal achievements-modal system-modal ${view === 'all' ? 'achievements-all-view' : 'achievements-overview-view'}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="achievements-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={dialog.onKeyDown}
      >
        {view === 'all' && (
          <button
            ref={backRef}
            className="modal-back-button"
            type="button"
            onClick={() => changeView('overview')}
            aria-label="Back to progress overview"
          >
            <ChevronLeft size={20} />
          </button>
        )}
        <button
          ref={dialog.closeRef}
          className="close-button"
          type="button"
          onClick={onClose}
          aria-label="Close progress"
        >
          <X size={21} />
        </button>
        {view === 'overview' ? (
          <>
            <div className="progress-heading rank-heading">
              <p className="eyebrow">Current rank</p>
              <h2 id="achievements-title">
                <span className="sr-only">Your progress · </span>
                {rank.title}
              </h2>
              <div className="rank-track" aria-hidden="true">
                <span style={{ width: `${rank.progress * 100}%` }} />
              </div>
              <p className="achievement-summary">
                {sameMilestone && <AchievementIcon id="ten" />}
                {rankMessage}
              </p>
            </div>
            <div
              className="dialog-scroll"
              key="overview"
              role="region"
              aria-label="Progress overview"
              tabIndex={0}
            >
              {!sameMilestone && (
                <div className="goal">
                  <span className="goal-medal" aria-hidden="true">
                    {goal ? (
                      <AchievementIcon id={goal.id} secret={goal.secret} />
                    ) : (
                      <Trophy />
                    )}
                  </span>
                  <div>
                    <p className="goal-kicker">
                      {goal ? 'Next achievement' : 'Collection complete'}
                    </p>
                    <h3>{goal ? goal.title : 'All achievements earned'}</h3>
                    <p>{goalDescription ?? 'Try beating your best time.'}</p>
                  </div>
                </div>
              )}
              {stats.completed > 0 && (
                <>
                  <div className="stats-grid">
                    <div>
                      <strong>{stats.completed}</strong>
                      <span>Levels won</span>
                    </div>
                    <div>
                      <strong>{stats.flawless}</strong>
                      <span>No mistakes</span>
                    </div>
                    <div>
                      <strong>{stats.noHint}</strong>
                      <span>No hints</span>
                    </div>
                  </div>
                  <Records stats={stats} />
                </>
              )}
              <button
                ref={allRef}
                className="achievements-toggle"
                type="button"
                aria-label="All achievements"
                aria-describedby="collection-count"
                onClick={() => changeView('all')}
              >
                <span className="collection-heading">
                  All achievements{' '}
                  <span id="collection-count">
                    {unlockedCount} of {achievements.length}
                  </span>
                  <ChevronRight size={18} aria-hidden="true" />
                </span>
                <span className="collection-strip" aria-hidden="true">
                  {achievements.map((a) => (
                    <span key={a.id} className={a.unlocked ? 'earned' : ''}>
                      <AchievementIcon
                        id={a.id}
                        secret={a.secret && !a.unlocked}
                      />
                      {a.unlocked && <Check size={13} strokeWidth={3} />}
                    </span>
                  ))}
                </span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="progress-heading nested-heading">
              <p className="eyebrow">PROGRESS</p>
              <h2 id="achievements-title">All achievements</h2>
              <p className="achievement-summary">
                {unlockedCount} unlocked · {achievements.length - unlockedCount}{' '}
                remaining
              </p>
            </div>
            <div
              className="achievement-list achievement-list-all dialog-scroll"
              key="all"
              tabIndex={0}
              role="region"
              aria-label="Achievement list"
            >
              {achievements.map((i) => (
                <article
                  className={`achievement-row ${i.unlocked ? 'unlocked' : 'locked'}`}
                  key={i.id}
                >
                  <span className="achievement-row-icon">
                    <AchievementIcon
                      id={i.id}
                      secret={i.secret && !i.unlocked}
                    />
                  </span>
                  <div>
                    <strong>{i.title}</strong>
                    <small>
                      {i.description}
                      {!i.unlocked && i.progress && ` · ${i.progress}`}
                    </small>
                  </div>
                  <span className="achievement-state">
                    <span className="sr-only">
                      {i.unlocked ? 'Unlocked' : 'Locked'}
                    </span>
                    {i.unlocked ? <Check size={17} /> : <Lock size={15} />}
                  </span>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
