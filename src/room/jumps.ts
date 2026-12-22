import { castCats, puzzleCoats } from './accents';
import type { Piece } from './plan';
import { landing } from './landing';

// The furniture and props reach their last keyframe before the first crouch.
export const furnishedAt = 2200;
export const firstPeek = furnishedAt + 105;
export const duration = 4640;
const lastPeek = duration - 1130;
const lastLead = 214;
const softFlight = 329;
const softRelax = 146;

// The handle can reach the last furnishing frame, but only a confirmed
// release starts the independent clock for the cats.
export function roomTime(
  progress: number,
  sinceLock: number | null,
  reduced: boolean,
) {
  if (sinceLock === null || progress < 1) {
    return (reduced && progress > 0 ? 1 : progress) * furnishedAt;
  }
  return reduced ? duration : Math.min(duration, furnishedAt + sinceLock);
}

// Place a short pounce beside the target, never a flight across the board.
export function planJumps(
  index: number,
  board: readonly number[],
  parts: readonly Piece[],
) {
  const n = Math.sqrt(board.length);
  const cats = castCats(index, n);
  const faces = puzzleCoats(index, n);
  const seats = parts.filter((p) => p.kind === 'seat');
  const arrivals = board
    .flatMap((value, id) => {
      if (value !== 2) return [];
      const row = Math.floor(id / n),
        col = id % n;
      const cat = cats[row];
      const seat = seats.find((p) => p.cells.includes(id));
      const soft = !!seat;
      const offset = seat ? landing(seat, col, row) : { x: 0, y: 0 };
      const priority = parts[0]?.cells.includes(id) ? 2 : soft ? 1 : 0;
      const order = [
        row + 0.4 * col,
        col - 0.3 * row,
        n - row - 0.36 * col,
        n - col + 0.44 * row,
      ][index % 4];
      return [{ ...cat, id, row, col, soft, offset, priority, order }];
    })
    .sort((a, b) => a.order - b.order);
  if (arrivals.length) {
    const star = arrivals.reduce((a, b) => (b.priority >= a.priority ? b : a));
    arrivals.push(...arrivals.splice(arrivals.indexOf(star), 1));
  }
  return arrivals.map((cat, rank) => {
    const final = rank === arrivals.length - 1;
    const beat = rank / Math.max(1, arrivals.length - 2);
    const peek = final
      ? lastPeek
      : firstPeek + (lastPeek - firstPeek - 195) * beat;
    // The cat on the sofa waits a beat before pushing off.
    const habit = (index + cat.col + cat.row * 3) % 4;
    const launch = peek + (final ? lastLead : [178, 196, 187, 205][habit]);
    const touch =
      launch + (cat.soft ? softFlight : [300, 313, 320, 306][habit]);
    const relax = touch + (cat.soft ? softRelax : 113);
    const face = faces[cat.row]!;
    const sleep = [0, 2, 7, 9].includes(face);
    const resting = sleep
      ? (['curl', 'loaf', 'stretch'] as const)[(cat.row + index + face) % 3]
      : (['sit', 'belly', 'loaf', 'sit'] as const)[
          (cat.col + index + face) % 4
        ];
    return {
      ...cat,
      peek,
      launch,
      touch,
      relax,
      habit,
      face,
      resting,
      sign: cat.mirror ? -1 : 1,
    };
  });
}
export type Jump = ReturnType<typeof planJumps>[number];

// The tail is the last animated part of a resting cat.
const tailDuration = 411;
const tailLead = 12;
export const settledAt = (c: Jump) => c.relax + tailDuration - tailLead;

// Reuse the identical frames at both ends of the jump sequence. The
// completion callback still follows the original clock, even at 120 Hz.
export const lastMotionAt =
  lastPeek + lastLead + softFlight + softRelax + tailDuration - tailLead;
export function roomPose(time: number) {
  if (time >= lastMotionAt) return duration;
  return time > furnishedAt && time <= firstPeek ? furnishedAt : time;
}

function ease(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// The root moves on the floor plane, height stays independent of the contact
// shadow. Paws absorb the impact before the hips arrive and the tail follows.
export function jumpAt(c: Jump, ms: number) {
  if (ms <= c.peek) return null;
  const lead = (ms - c.peek) / (c.launch - c.peek);
  const flight = Math.min(
    1,
    Math.max(0, (ms - c.launch) / (c.touch - c.launch)),
  );
  const land = ms - c.touch;
  const z = 4 * flight * (1 - flight);
  const lift = ease(lead / 0.67);
  const crouch = ease((lead - 0.38) / 0.45) * (1 - ease((lead - 0.83) / 0.25));
  const stride = ease(flight);
  const rear = ease((land + 64) / 180);
  const squash = ease((land + 20) / (c.soft ? 202 : 164));
  const impact = 4 * squash * (1 - squash);
  const reach =
    ease((flight - 0.12) / 0.46) * (1 - ease((flight - 0.77) / 0.23));
  const rest = ease((ms - c.relax) / 355);
  const tail = ease((ms - c.relax + tailLead) / tailDuration);
  const weight = 4 * rest * (1 - rest);
  const x = c.sign * (0.065 + c.habit * 0.015) * (1 - stride);
  const y = c.row === 0 ? 0.085 * z : -(c.soft ? 0.17 : 0.135) * (1 - stride);
  const turn = c.sign * (0.105 * (1 - stride) - 0.046 * z + 0.09 * weight);
  return {
    x: flight === 1 ? 0 : x,
    y: flight === 1 ? 0 : y,
    z,
    turn: rest === 1 ? 0 : turn,
    crouch,
    reach,
    impact,
    rear,
    rest,
    tail,
    flight,
    scale: 0.69 + 0.31 * lift + 0.115 * z,
    opacity: ease(lead / 0.56),
  };
}
export type Motion = NonNullable<ReturnType<typeof jumpAt>>;
