import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { CellState, Level } from '../game';
import imageUrl from './living.avif';
import faceUrl from '../attic/faces.webp';
import { followRoll } from './light';
import { roomFrames } from './frames';
import { createTurns } from './turns';
import { duration, roomPose, roomTime } from './jumps';
import { roomPixels } from './stage';
import './room.css';

async function load(url: string) {
  const img = new Image();
  img.decoding = 'async';
  img.fetchPriority = 'low';
  img.src = url;
  await img.decode();
  return img;
}
async function assets() {
  const [renderer, furniture, faces] = await Promise.all([
    import('./paint'),
    load(imageUrl),
    load(faceUrl),
  ]);
  return { renderer, furniture, faces };
}
let decoded: Promise<Awaited<ReturnType<typeof assets>> | null> | undefined;
export function warmRoom() {
  decoded ??= assets().catch(() => {
    decoded = undefined;
    return null;
  });
  return decoded;
}

// Keep the artwork off the critical path. The win handler can promote it at any time.
export function queueRoom() {
  let timer = 0;
  const start = () => {
    // Let the initial roll finish before decoding the large furniture atlas.
    timer = window.setTimeout(() => void warmRoom(), 810);
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
  return () => {
    window.removeEventListener('load', start);
    window.clearTimeout(timer);
  };
}

export type RoomControl = {
  seek: (progress: number, follow?: (value: number) => void) => void;
  ready: () => boolean;
  catchUp: () => Promise<void> | undefined;
  playArrivals: () => Promise<void>;
};
type Props = {
  restored?: boolean;
  board: CellState[];
  level: Level;
  levelIndex: number;
  control?: RefObject<RoomControl | null>;
};
export function RoomReveal({
  board,
  level,
  levelIndex,
  control,
  restored = false,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  // The last Auto X timers may update marks after the winning move.
  const [winningBoard] = useState(board);
  const turnsRef = useRef<ReturnType<typeof createTurns> | null>(null);
  useLayoutEffect(() => {
    turnsRef.current?.refreshMarks();
  }, [board]);
  useEffect(() => {
    const canvas = ref.current;
    const grid = canvas?.parentElement?.querySelector<HTMLElement>('.board');
    const ctx = canvas?.getContext('2d');
    if (!canvas || !(grid instanceof HTMLElement) || !ctx || !control) return;
    const stage = grid.closest<HTMLElement>('.board-stage');
    let frame = 0,
      disposed = false,
      progress = restored ? 1 : 0,
      target = progress,
      lastFrame = 0;
    let releasedAt: number | null = null;
    let movedAt: number | null = null;
    let lockedAt: number | null = null;
    let caughtUp: (() => void) | undefined;
    let finish: (() => void) | undefined;
    let observer: ResizeObserver | undefined;
    let paint: ReturnType<typeof roomFrames> | undefined;
    let displayed = 0;
    let followSlider: ((value: number) => void) | undefined;
    let skipped = false;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const turns = createTurns(grid, level.size);
    turnsRef.current = turns;
    const render = () => {
      frame = 0;
      if (disposed || !paint) return;
      const now = performance.now();
      progress = reduced.matches
        ? target
        : followRoll(
            progress,
            target,
            now - lastFrame,
            releasedAt === null ? 0 : now - releasedAt,
            movedAt === null ? 0 : now - movedAt,
          );
      lastFrame = now;
      if (finish && lockedAt === null && progress === 1) lockedAt = now;
      const elapsed = lockedAt === null ? null : now - lockedAt;
      const time = restored
        ? duration
        : roomTime(progress, elapsed, reduced.matches);
      const position = progress;
      const simple = reduced.matches;
      const follow = followSlider;
      const arrivals = restored
        ? 'resting'
        : lockedAt === null
          ? 'waiting'
          : time < duration
            ? 'playing'
            : 'resting';
      // Commit the tiles, the automated roll and the room together. A
      // direct drag still moves the handle immediately under the finger.
      paint.draw(roomPose(time), () => {
        displayed = position;
        turns.sync(position, simple);
        if (arrivals === 'waiting' && follow === followSlider)
          follow?.(position);
        const opacity = String(simple ? position : position > 0 ? 1 : 0);
        if (canvas.style.opacity !== opacity) canvas.style.opacity = opacity;
        const percent = String(Math.round(position * 100));
        if (canvas.dataset.progress !== percent)
          canvas.dataset.progress = percent;
        if (stage && stage.dataset.roomReady !== arrivals)
          stage.dataset.roomReady = arrivals;
        if (canvas.dataset.arrivals !== arrivals)
          canvas.dataset.arrivals = arrivals;
        if (position === target && progress === target) {
          caughtUp?.();
          caughtUp = undefined;
        }
        if (arrivals === 'resting') {
          finish?.();
          finish = undefined;
        }
      });
      if (progress !== target || (lockedAt !== null && time < duration))
        frame = requestAnimationFrame(render);
    };
    const schedule = () => {
      if (paint && !frame) frame = requestAnimationFrame(render);
    };
    control.current = {
      seek(value, follow) {
        const next = Math.min(1, Math.max(0, value));
        followSlider = follow;
        if (!paint) follow?.(next);
        if (next === target) return;
        const inSync = progress === target;
        const returning = next < target;
        target = next;
        movedAt = performance.now();
        releasedAt = null;
        lockedAt = null;
        // The slider already runs on the frame clock during playback.
        // Only pointer events need to be coalesced into the next frame.
        if (follow && paint) {
          if (frame) cancelAnimationFrame(frame);
          // Don't jump ahead to an unpainted frame on a quick release.
          if (returning && next > progress) {
            followSlider = undefined;
            follow(next);
            frame = 0;
            return;
          }
          if (inSync) progress = target;
          render();
        } else schedule();
      },
      ready: () => !!paint,
      catchUp() {
        if (!paint || (progress === target && displayed === target)) return;
        releasedAt = performance.now();
        return new Promise<void>((resolve) => {
          caughtUp = resolve;
          schedule();
        });
      },
      async playArrivals() {
        if (target !== 1 || lockedAt !== null) return;
        // Allow a cold download to finish on release. If it stalls, keep
        // the solved grid and let the player continue without a late swap.
        if (!paint) {
          let timer = 0;
          await Promise.race([
            prepared,
            new Promise<void>((resolve) => {
              timer = window.setTimeout(resolve, 2000);
            }),
          ]);
          window.clearTimeout(timer);
          if (disposed || !paint) {
            skipped = true;
            return;
          }
        }
        return new Promise<void>((resolve) => {
          // A late download can bypass catchUp. Start the cat clock now
          // only if the last furnishing frame has already been drawn.
          if (progress === 1) lockedAt = performance.now();
          else releasedAt = performance.now();
          finish = resolve;
          schedule();
        });
      },
    };
    reduced.addEventListener('change', schedule);
    const prepared = warmRoom().then((images) => {
      if (disposed || skipped || !images) return;
      const resize = () => {
        const width = grid.clientWidth;
        if (!width || skipped) return;
        const px = roomPixels(width, devicePixelRatio);
        if (paint && canvas.width === px) return;
        cancelAnimationFrame(frame);
        paint?.stop();
        canvas.width = canvas.height = px;
        ctx.imageSmoothingQuality = 'high';
        paint = roomFrames(
          ctx,
          images,
          winningBoard,
          levelIndex,
          !reduced.matches,
        );
        render();
      };
      // Start at the real field and catch up to the latest held position.
      resize();
      observer = new ResizeObserver(resize);
      observer.observe(grid);
    });
    return () => {
      turnsRef.current = null;
      turns.clear();
      disposed = true;
      caughtUp?.();
      finish?.();
      control.current = null;
      cancelAnimationFrame(frame);
      paint?.stop();
      // Release the device-sized backing store on unmount, including WebKit.
      canvas.width = canvas.height = 0;
      observer?.disconnect();
      reduced.removeEventListener('change', schedule);
      if (stage) delete stage.dataset.roomReady;
      delete canvas.dataset.progress;
      delete canvas.dataset.arrivals;
    };
  }, [winningBoard, level, levelIndex, control, restored]);
  return <canvas className="room-reveal" ref={ref} aria-hidden="true" />;
}
