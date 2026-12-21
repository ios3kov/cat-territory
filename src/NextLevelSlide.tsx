import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { ArrowRight, ChevronRight, LoaderCircle } from 'lucide-react';
import { haptic } from './haptics';
import { furnishedAt } from './room/jumps';
import type { RoomControl } from './room/RoomReveal';

type Props = {
  restored?: boolean;
  prepared?: boolean;
  ready: boolean;
  onNext: () => Promise<void>;
  onProgress?: RoomControl['seek'];
  onCatchUp?: () => Promise<void> | undefined;
  onConfirmed?: () => Promise<void> | undefined;
};
type Phase =
  | 'idle'
  | 'dragging'
  | 'returning'
  | 'settling'
  | 'confirmed'
  | 'resting'
  | 'loading'
  | 'handoff'
  | 'error';
type Drag = {
  id: number;
  x: number;
  y: number;
  travel: number;
  target: HTMLDivElement;
};
const THRESHOLD = 0.8;
const SETTLE_MS = 90;
const clamp = (value: number) => Math.max(0, Math.min(1, value));

// Reveal a fixed path without stretching the loose loop or moving the laid yarn.
// Omitting a viewBox keeps the coordinates in CSS pixels on every phone.
const strand = `M5 14 C14 22 41 21 42 10
  C43 1 27 3 30 13 C35 28 73 12 105 16
  S151 22 189 17 S246 15 277 18
  S318 14 351 16 S403 20 431 17 S478 16 500 18`;

function YarnTrail() {
  return (
    <span className="slide-track-fill" aria-hidden="true">
      <svg aria-hidden="true" fill="none" strokeLinecap="round">
        <path
          d={strand}
          stroke="#341200"
          strokeWidth="4.5"
          opacity=".42"
          transform="translate(0 1.4)"
        />
        <path d={strand} stroke="#a84b0b" strokeWidth="3.5" />
        <path
          d={strand}
          stroke="#efa029"
          strokeWidth="2.65"
          transform="translate(0 -.32)"
        />
        <path
          d={strand}
          stroke="#ffda78"
          strokeWidth="1.05"
          strokeDasharray="1.4 1.8 2.2 1.5 1.9 1.7"
          transform="translate(0 -.94)"
        />
      </svg>
    </span>
  );
}

export function NextLevelSlide({
  restored = false,
  prepared = false,
  ready,
  onNext,
  onProgress,
  onCatchUp,
  onConfirmed,
}: Props) {
  const track = useRef<HTMLDivElement>(null),
    handle = useRef<HTMLDivElement>(null),
    drag = useRef<Drag | null>(null),
    submitting = useRef(false),
    mounted = useRef(false),
    focusAfterArrival = useRef(false),
    nextButton = useRef<HTMLButtonElement>(null),
    progressRef = useRef(0),
    travelRef = useRef(0),
    returnFrame = useRef<number | null>(null);
  const [armed, setArmed] = useState(false),
    [phase, setPhase] = useState<Phase>(restored ? 'resting' : 'idle');

  const moveHandle = useCallback((next: number) => {
    if (track.current) {
      track.current.style.setProperty(
        '--slide-offset',
        `${next * travelRef.current}px`,
      );
      track.current.style.setProperty('--slide-progress', String(next));
    }
    if (handle.current)
      handle.current.dataset.progress = String(Math.round(next * 100));
  }, []);
  const setScrubProgress = useCallback(
    (value: number, inFrame = false) => {
      const next = clamp(value);
      progressRef.current = next;
      if (!inFrame || !onProgress) moveHandle(next);
      onProgress?.(next, inFrame ? moveHandle : undefined);
    },
    [onProgress, moveHandle],
  );
  const stopReturn = useCallback(() => {
    if (returnFrame.current !== null) cancelAnimationFrame(returnFrame.current);
    returnFrame.current = null;
  }, []);
  const animateReturn = useCallback(() => {
    stopReturn();
    const from = progressRef.current;
    if (from <= 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setScrubProgress(0);
      setPhase('idle');
      return;
    }
    setPhase('returning');
    const duration = 110 + from * 190;
    const started = performance.now();
    const tick = (now: number) => {
      if (!mounted.current) return;
      const t = clamp((now - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setScrubProgress(from * (1 - eased), true);
      if (t < 1) returnFrame.current = requestAnimationFrame(tick);
      else {
        returnFrame.current = null;
        setScrubProgress(0);
        setPhase('idle');
      }
    };
    returnFrame.current = requestAnimationFrame(tick);
  }, [setScrubProgress, stopReturn]);
  const settleAtEnd = useCallback(
    (playbackMs: number) =>
      new Promise<void>((resolve) => {
        stopReturn();
        const from = progressRef.current;
        if (
          from >= 1 ||
          matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
          setScrubProgress(1);
          resolve();
          return;
        }
        const started = performance.now();
        const tick = (now: number) => {
          if (!mounted.current) {
            resolve();
            return;
          }
          const t = clamp((now - started) / (playbackMs || SETTLE_MS));
          const eased = playbackMs
            ? t - (0.34 * Math.sin(t * Math.PI * 2)) / (Math.PI * 2)
            : 1 - Math.pow(1 - t, 3);
          setScrubProgress(from + (1 - from) * eased, true);
          if (t < 1) returnFrame.current = requestAnimationFrame(tick);
          else {
            returnFrame.current = null;
            resolve();
          }
        };
        returnFrame.current = requestAnimationFrame(tick);
      }),
    [setScrubProgress, stopReturn],
  );
  const releaseDragCapture = useCallback(() => {
    const current = drag.current;
    if (!current) return false;
    drag.current = null;
    if (current.target.hasPointerCapture(current.id))
      current.target.releasePointerCapture(current.id);
    return true;
  }, []);
  const cancelDrag = useCallback(
    (animate = true) => {
      if (!releaseDragCapture()) return;
      if (animate) animateReturn();
      else {
        stopReturn();
        setScrubProgress(0);
        setPhase('idle');
      }
    },
    [animateReturn, releaseDragCapture, setScrubProgress, stopReturn],
  );

  useEffect(() => {
    mounted.current = true;
    const measure = () => {
      cancelDrag(false);
      const nextTravel = Math.max(
        0,
        (track.current?.clientWidth ?? 0) - (handle.current?.offsetWidth ?? 0),
      );
      travelRef.current = nextTravel;
      const diameter =
        handle.current?.querySelector<HTMLElement>(
          '.slide-handle-face',
        )?.offsetWidth;
      if (diameter)
        track.current?.style.setProperty(
          '--roll-angle',
          String((2 * nextTravel) / diameter) + 'rad',
        );
      track.current?.style.setProperty(
        '--slide-offset',
        `${progressRef.current * nextTravel}px`,
      );
    };
    const blur = () => cancelDrag(true);
    const resize = () => cancelDrag(false);
    const hide = () => {
      if (document.visibilityState === 'hidden') cancelDrag(false);
    };
    const observer = new ResizeObserver(measure);
    if (track.current) observer.observe(track.current);
    measure();
    window.addEventListener('blur', blur);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', hide);
    return () => {
      mounted.current = false;
      drag.current = null;
      stopReturn();
      observer.disconnect();
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [cancelDrag, stopReturn]);

  useEffect(() => {
    setArmed(false);
    if (!ready) return;
    // Arm on the next frame: the winning pointer sequence has ended, while the
    // newly visible track responds immediately to the player's next gesture.
    const frame = requestAnimationFrame(() => setArmed(true));
    return () => cancelAnimationFrame(frame);
  }, [ready]);

  // The last landing unlocks a tap. It never starts the following puzzle.
  useEffect(() => {
    if (phase !== 'resting' && phase !== 'error') return;
    if (focusAfterArrival.current && document.activeElement === document.body)
      nextButton.current?.focus({ preventScroll: true });
    focusAfterArrival.current = false;
  }, [phase]);

  const reveal = async (playbackMs = 0, transferFocus = false) => {
    // A successful pointerup clears capture while React still reports
    // 'dragging'. The button starts at 'idle'. Never accept a held pointer.
    if (
      submitting.current ||
      drag.current ||
      (phase !== 'idle' && phase !== 'dragging')
    )
      return;
    submitting.current = true;
    focusAfterArrival.current = transferFocus;
    try {
      // Finish any trailing tile turns from a fast flick before moving
      // the ball and the room together through the final few percent.
      if (!playbackMs) await onCatchUp?.();
      if (!mounted.current) return;
      setPhase('settling');
      await settleAtEnd(playbackMs);
      await onCatchUp?.();
      if (!mounted.current) return;
      setPhase('confirmed');
      haptic('next');
      await onConfirmed?.();
    } finally {
      submitting.current = false;
      if (mounted.current) setPhase('resting');
    }
  };
  const continueLevel = async () => {
    if (
      !ready ||
      submitting.current ||
      (phase !== 'resting' && phase !== 'error')
    )
      return;
    submitting.current = true;
    focusAfterArrival.current = document.activeElement === nextButton.current;
    setPhase('loading');
    try {
      await onNext();
      if (mounted.current) setPhase('handoff');
    } catch {
      // A network retry should not replay the room or the jump sequence.
      if (mounted.current) setPhase('error');
    } finally {
      submitting.current = false;
    }
  };
  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (
      !armed ||
      !ready ||
      submitting.current ||
      phase !== 'idle' ||
      drag.current ||
      !event.isPrimary ||
      event.button !== 0 ||
      travelRef.current <= 0
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    stopReturn();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      return;
    }
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      travel: travelRef.current,
      target: event.currentTarget,
    };
    event.currentTarget.focus({ preventScroll: true });
    setScrubProgress(0);
    setPhase('dragging');
  };
  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    if (
      Math.abs(event.clientY - current.y) > 80 ||
      (event.pointerType === 'mouse' && !(event.buttons & 1))
    ) {
      cancelDrag();
      return;
    }
    const nextProgress = clamp((event.clientX - current.x) / current.travel);
    setScrubProgress(nextProgress);
  };
  const pointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const progress = clamp((event.clientX - current.x) / current.travel);
    if (progress >= THRESHOLD && Math.abs(event.clientY - current.y) <= 80) {
      // A browser may coalesce the last move into the release.
      if (progress !== progressRef.current) setScrubProgress(progress);
      releaseDragCapture();
      void reveal();
    } else cancelDrag(true);
  };
  const presented =
    phase === 'resting' ||
    phase === 'loading' ||
    phase === 'error' ||
    phase === 'handoff';
  const locked = !armed || !ready || (phase !== 'idle' && phase !== 'dragging');
  return (
    <div
      ref={track}
      data-testid="next-level-slide"
      data-state={phase}
      data-presented={presented || undefined}
      data-restored-room={restored || undefined}
      className={`next-level-slide ${ready ? 'is-ready' : ''}`}
      role="group"
      aria-label="Level complete"
      aria-busy={phase === 'loading'}
    >
      <YarnTrail />
      <div className="slide-copy" aria-hidden="true">
        <strong>Roll to reveal the room</strong>
      </div>
      <ChevronRight
        className="slide-destination"
        size={21}
        aria-hidden="true"
      />
      <div
        ref={handle}
        className="slide-handle"
        aria-hidden="true"
        data-progress="0"
        data-disabled={locked}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={(event) => {
          if (drag.current?.id === event.pointerId) cancelDrag();
        }}
        onLostPointerCapture={(event) => {
          if (drag.current?.id === event.pointerId) cancelDrag();
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="slide-handle-face" aria-hidden="true" />
      </div>
      {presented ? (
        <button
          ref={nextButton}
          className="room-next"
          type="button"
          disabled={!ready || phase === 'loading' || phase === 'handoff'}
          onClick={() => void continueLevel()}
          onKeyDown={(event) => {
            if (event.repeat && (event.key === 'Enter' || event.key === ' '))
              event.preventDefault();
          }}
        >
          {phase === 'loading' && !prepared ? (
            <>
              Preparing next level…{' '}
              <LoaderCircle
                className="slide-spinner"
                size={20}
                aria-hidden="true"
              />
            </>
          ) : (
            <>
              <span>
                {phase === 'error' ? 'Retry next level' : 'Next level'}
              </span>
              <ArrowRight size={21} strokeWidth={2.5} aria-hidden="true" />
            </>
          )}
        </button>
      ) : (
        <button
          type="button"
          className="slide-assistive-action"
          disabled={locked || phase === 'dragging'}
          onClick={(event) =>
            void reveal(
              furnishedAt,
              document.activeElement === event.currentTarget,
            )
          }
        >
          Reveal the room
        </button>
      )}
      <span className="sr-only" role="status">
        {phase === 'error'
          ? 'Could not prepare the next level. Try again.'
          : phase === 'resting'
            ? 'Room ready. Choose Next level when you are ready.'
            : phase === 'loading'
              ? 'Preparing next level.'
              : ''}
      </span>
    </div>
  );
}
