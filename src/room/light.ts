// The light, the game pieces and the furniture all sample the same distance
// from the lower left corner. No independent timers while dragging.
import { field, left, top, type Ctx } from './stage';

const east = 0.77,
  north = 1 - east;
const reach = 0.595,
  start = 0.05;
export const halfTurn = 0.078;
export const waveEnd = start + reach + halfTurn;
const ease = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
export function lightAt(x: number, y: number) {
  return start + reach * (east * x + north * (1 - y));
}

// Two solid adjacent faces rotate around their shared edge. The projection
// keeps the far edges on the cell boundaries, even at 45 degrees.
export function turnStart(at: number, cat: boolean) {
  const edge = at - halfTurn;
  // A whole face tucks away while its tile is flat. At the near corner
  // reserve some travel for this even when the wave starts immediately.
  return cat ? Math.max(0.022, Math.max(edge, 0.078) - 0.068) : edge;
}
export function tileTurn(p: number, at: number, cat = false) {
  if (p >= at + halfTurn) return 'floor';
  const startAt = turnStart(at, cat);
  if (p <= startAt) return 'puzzle';
  const pivot = cat ? Math.max(at - halfTurn, 0.078) : startAt;
  const t = (p - pivot) / (at + halfTurn - pivot);
  const turn = ease(t);
  const rad = (turn * Math.PI) / 2;
  const s = Math.sin(rad),
    c = Math.cos(rad);
  const lift = 2 * s * c;
  const seam = s / (s + c);
  const tuck = cat ? (p - startAt) / (pivot - startAt) : 1;
  const peek = cat ? Math.sin(Math.PI * ease(tuck / 0.4)) : 0;
  const duck = cat ? ease((tuck - 0.16) / 0.82) : 1;
  return {
    turn,
    seam,
    lift,
    // The window is above and to the right. As the old face turns away
    // a narrow reflection crosses it. The incoming face starts in shade.
    shade: 0.58 * (1 - s) + 0.14 * lift,
    glint: 0.36 * Math.pow(Math.max(0, Math.cos(2 * (rad - 0.51))), 8),
    height: 1 + 0.17 * lift,
    frontScale: 1 / (c + 0.7 * s),
    backScale: 1 / (s + 0.7 * c),
    headY: 28 * duck - 3 * peek,
    headScale: (1 - duck) * (1 + 0.038 * peek),
    headTilt: 2.5 * peek - 5 * duck,
  };
}

const maxCatchUpMs = 750;

// Match a steady hand exactly. If a flick crosses the board in a few
// events, finish the remaining turns before the first kitten can jump.
export function followRoll(
  progress: number,
  target: number,
  elapsed: number,
  releasedFor = 0,
  heldFor = 0,
) {
  // A held pointer can also outrun the painter. Preserve the first turns,
  // then catch up to the stationary thumb without replaying stale frames.
  const catchUpFor = Math.max(releasedFor, heldFor - 120);
  if (target <= progress || catchUpFor >= maxCatchUpMs) return target;
  const dt = Math.max(0, elapsed);
  const step = Math.min(0.046, dt / 400);
  const catchUp = Math.min(dt, catchUpFor) / maxCatchUpMs;
  return Math.min(target, progress + Math.max(step, catchUp));
}

export function roomLight(n: number) {
  // Only a few highlights catch the bevels. Positions, drift and falloff are
  // functions of travel so winding back passes through the very same frame.
  const span = n - 1;
  const motes = Array.from({ length: 37 }, (_, i) => {
    const glint = i % 4 === 0 && i / 4 < span * span;
    // Step through distinct internal junctions on every supported board.
    const junction =
      (Math.floor(i / 4) * 11 + Math.floor(n / 2)) % (span * span);
    const x = glint ? (1 + (junction % span)) / n : ((i * 37 + 13) % 101) / 101;
    const y = glint
      ? (1 + Math.floor(junction / span)) / n
      : 0.06 + (0.92 * ((i * 67 + 6) % 103)) / 103;
    return {
      x: x * field,
      y: y * field,
      t: lightAt(x, y),
      glint,
      radius: glint ? 10 + (i % 7) : 2.2 + (i % 3),
    };
  });
  return (g: Ctx, p: number) => {
    g.save();
    g.translate(left, top);
    // The tiles themselves carry the travelling highlights. Settle the
    // floor into the same ambient shade as the finished room.
    g.fillStyle = 'rgba(0,0,0,.1)';
    g.globalAlpha = ease((p - 0.44) / 0.38);
    g.fillRect(0, 0, field, field);
    if (p >= start + reach + 0.1) {
      g.restore();
      return;
    }
    const intensity = ease(p / 0.079);
    for (const dust of motes) {
      const age = (p - dust.t + 0.028) / 0.128;
      if (age <= 0 || age >= 1) continue;
      const v = Math.sin(Math.PI * age);
      const r = dust.radius * v;
      const px = dust.x + (dust.glint ? 0 : age * 22);
      const py = dust.y - (dust.glint ? 0 : age * 68);
      g.globalAlpha = intensity * v * (dust.glint ? 0.93 : 0.83);
      g.fillStyle = '#fff7ce';
      g.beginPath();
      if (dust.glint) {
        g.moveTo(px, py - r * 1.2);
        g.quadraticCurveTo(px + r * 0.08, py - r * 0.13, px + r * 0.89, py);
        g.quadraticCurveTo(px + r * 0.08, py + r * 0.13, px, py + r * 1.2);
        g.quadraticCurveTo(px - r * 0.08, py + r * 0.13, px - r * 0.89, py);
        g.quadraticCurveTo(px - r * 0.08, py - r * 0.13, px, py - r * 1.2);
      } else g.arc(px, py, r, 0, 2 * Math.PI);
      g.fill();
    }
    g.restore();
  };
}
