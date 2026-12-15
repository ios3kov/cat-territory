// The light, the game pieces and the furniture all sample the same distance
// from the lower left corner. No independent timers while dragging.
import { field, left, top } from './stage';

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
export function tileTurn(p: number, at: number) {
  const t = (p - at + halfTurn) / (2 * halfTurn);
  if (t <= 0) return 'puzzle';
  if (t >= 1) return 'floor';
  const turn = ease(t);
  const rad = (turn * Math.PI) / 2;
  const s = Math.sin(rad),
    c = Math.cos(rad);
  const lift = 2 * s * c;
  const seam = s / (s + c);
  const peek = Math.sin(Math.PI * ease(t / 0.38));
  const duck = ease((t - 0.21) / 0.46);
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
    headY: 126 * duck - 7 * peek,
    headTilt: 5 * peek - 13 * duck,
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
) {
  if (target <= progress || releasedFor >= maxCatchUpMs) return target;
  const dt = Math.max(0, elapsed);
  const step = Math.min(0.046, dt / 400);
  // Below 30 fps, don't replay missed frames after a confirmed release.
  // Count only time since release, never the idle time before the drag.
  const catchUp = Math.min(dt, releasedFor) / maxCatchUpMs;
  return Math.min(target, progress + Math.max(step, catchUp));
}

type Ctx = CanvasRenderingContext2D;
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
    if (p >= start + reach * 1.32) {
      g.fillStyle = 'rgba(0,0,0,.1)';
      g.fillRect(0, 0, field, field);
      g.restore();
      return;
    }
    // One feathered diagonal shaft, like the window light on the tray.
    // The transparent leading side leaves the real puzzle untouched.
    const unit = field / (east * east + north * north);
    const front = (p - start) / reach;
    const x = unit * east,
      y = -unit * north;
    const sun = g.createLinearGradient(
      (front - 0.32) * x,
      field + (front - 0.32) * y,
      (front + 0.21) * x,
      field + (front + 0.21) * y,
    );
    sun.addColorStop(0, 'rgba(0,0,0,.1)');
    sun.addColorStop(0.18, 'rgba(85,43,6,.075)');
    sun.addColorStop(0.32, 'rgba(255,168,54,.13)');
    sun.addColorStop(0.43, 'rgba(255,193,71,.18)');
    sun.addColorStop(0.51, 'rgba(255,205,99,.22)');
    sun.addColorStop(0.599, 'rgba(255,236,164,.21)');
    sun.addColorStop(0.645, 'rgba(255,218,108,.14)');
    sun.addColorStop(0.75, 'rgba(255,208,89,.05)');
    sun.addColorStop(1, 'rgba(255,183,73,0)');
    const intensity = ease(p / 0.079);
    g.globalAlpha = intensity;
    g.fillStyle = sun;
    g.fillRect(0, 0, field, field);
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
