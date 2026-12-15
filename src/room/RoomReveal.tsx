import { useEffect, useRef, useState, type RefObject } from 'react';
import type { CellState, Level } from '../game';
import imageUrl from './living.avif';
import faceUrl from '../attic/faces.webp';
import { followRoll } from './light';
import type { createPainter } from './paint';
import { createTurns } from './turns';
import { duration, roomTime } from './jumps';
import { field } from './stage';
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
  seek: (progress: number, inFrame: boolean) => void;
  ready: () => boolean;
  catchUp: () => Promise<void> | undefined;
  playArrivals: () => Promise<void>;
};
type Props = {
  board: CellState[];
  level: Level;
  levelIndex: number;
  control?: RefObject<RoomControl | null>;
};
export function RoomReveal({ board, level, levelIndex, control }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  // The last Auto X timers may update marks after the winning move.
  const [winningBoard] = useState(board);
  useEffect(() => {
    const canvas = ref.current;
    const grid = canvas?.parentElement?.querySelector<HTMLElement>('.board');
    const ctx = canvas?.getContext('2d');
    if (!canvas || !(grid instanceof HTMLElement) || !ctx || !control) return;
    const stage = grid.closest<HTMLElement>('.board-stage');
    let frame = 0,
      disposed = false,
      progress = 0,
      target = 0,
      lastFrame = 0;
    let releasedAt: number | null = null;
    let lockedAt: number | null = null;
    let caughtUp: (() => void) | undefined;
    let finish: (() => void) | undefined;
    let observer: ResizeObserver | undefined;
    let paint: ReturnType<typeof createPainter> | undefined;
    let skipped = false;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const turns = createTurns(grid, level.size);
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
          );
      lastFrame = now;
      if (finish && lockedAt === null && progress === 1) lockedAt = now;
      const elapsed = lockedAt === null ? null : now - lockedAt;
      const time = roomTime(progress, elapsed, reduced.matches);
      turns.sync(progress, reduced.matches);
      paint(time);
      const opacity = String(reduced.matches ? progress : progress > 0 ? 1 : 0);
      if (canvas.style.opacity !== opacity) canvas.style.opacity = opacity;
      const percent = String(Math.round(progress * 100));
      if (canvas.dataset.progress !== percent)
        canvas.dataset.progress = percent;
      const arrivals =
        lockedAt === null ? 'waiting' : time < duration ? 'playing' : 'resting';
      if (stage && stage.dataset.roomReady !== arrivals)
        stage.dataset.roomReady = arrivals;
      if (canvas.dataset.arrivals !== arrivals)
        canvas.dataset.arrivals = arrivals;
      if (progress !== target || (lockedAt !== null && time < duration))
        frame = requestAnimationFrame(render);
      else {
        caughtUp?.();
        caughtUp = undefined;
        finish?.();
        finish = undefined;
      }
    };
    const schedule = () => {
      if (paint && !frame) frame = requestAnimationFrame(render);
    };
    control.current = {
      seek(value, inFrame) {
        const next = Math.min(1, Math.max(0, value));
        if (next === target) return;
        const inSync = progress === target;
        const returning = next < target;
        target = next;
        releasedAt = null;
        lockedAt = null;
        // The slider already runs on the frame clock during playback.
        // Only pointer events need to be coalesced into the next frame.
        if (inFrame && paint) {
          if (frame) cancelAnimationFrame(frame);
          // Don't jump ahead to an unpainted frame on a quick release.
          if (returning && next > progress) {
            frame = 0;
            return;
          }
          if (inSync) progress = target;
          render();
        } else schedule();
      },
      ready: () => !!paint,
      catchUp() {
        if (!paint || progress === target) return;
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
        const px = Math.min(
          field,
          Math.round(width * Math.min(2, Math.max(devicePixelRatio, 1.5))),
        );
        if (paint && canvas.width === px) return;
        cancelAnimationFrame(frame);
        canvas.width = canvas.height = px;
        paint = images.renderer.createPainter(
          ctx,
          images.furniture,
          winningBoard,
          levelIndex,
          images.faces,
        );
        render();
      };
      // Start at the real field and catch up to the latest held position.
      resize();
      observer = new ResizeObserver(resize);
      observer.observe(grid);
    });
    return () => {
      turns.clear();
      disposed = true;
      caughtUp?.();
      finish?.();
      control.current = null;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      reduced.removeEventListener('change', schedule);
      if (stage) delete stage.dataset.roomReady;
      delete canvas.dataset.progress;
      delete canvas.dataset.arrivals;
    };
  }, [winningBoard, level, levelIndex, control]);
  return <canvas className="room-reveal" ref={ref} aria-hidden="true" />;
}
