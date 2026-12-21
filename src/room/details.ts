import type { Furnishing } from './atlas';
import { surface, type Ctx, type Surface } from './stage';

const ease = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

// The last part of the same gesture plays out a short activity. No timers
// continue behind the waiting room. Every pose can be wound back.
export function activity(
  g: Ctx,
  item: Furnishing,
  w: number,
  h: number,
  age: number,
) {
  if (age >= 1010) return;
  if (item === 'studio') {
    // The poppy fills the sketchbook from the bottom of the stem to the petals.
    const p = ease((age - 280) / 660);
    if (p >= 1) return;
    g.save();
    g.translate(-0.045 * w, -0.051 * h);
    g.rotate(0.028);
    const edge = (0.325 - 0.69 * p) * h;
    const wash = g.createLinearGradient(0, edge - 0.16 * h, 0, edge + 0.08 * h);
    wash.addColorStop(0, '#fceac6');
    wash.addColorStop(0.52, '#ffeec9ee');
    wash.addColorStop(1, '#ffedc300');
    g.beginPath();
    g.roundRect(-0.193 * w, -0.314 * h, 0.386 * w, 0.641 * h, 0.012 * h);
    g.fillStyle = wash;
    g.globalAlpha *= 1 - ease((p - 0.84) / 0.16);
    g.fill();
    g.restore();
  }
  if (item === 'piano' && age > 286) {
    const notes = [7, 9, 11, 14, 18, 21];
    const step = (0.825 * w) / 28;
    g.save();
    for (const [i, key] of notes.entries()) {
      const t = (age - 302 - i * 85) / 221;
      if (t <= 0 || t >= 1) continue;
      const v = Math.sin(Math.PI * t);
      const x = -0.411 * w + step * key,
        y = h * 0.174;
      g.fillStyle = 'rgba(116,55,11,' + 0.6 * v + ')';
      g.fillRect(x, y, step * 0.87, h * 0.215);
      g.fillStyle = 'rgba(255,226,131,' + 0.91 * v + ')';
      g.fillRect(x, y + h * 0.138, step * 0.87, h * 0.072);
    }
    g.restore();
  }
  if (item === 'vinyl' && age > 251) {
    const t = ease((age - 251) / 745);
    if (t >= 1) return;
    // A narrow reflection follows the grooves, clear of the tonearm.
    g.save();
    g.translate(-0.02 * w, -0.035 * h);
    g.rotate(-Math.PI * 2 * (1 - t));
    g.globalAlpha *= 0.34 * Math.sin(Math.PI * t);
    g.fillStyle = '#fff0b0';
    for (let i = 0; i < 2; i++) {
      g.beginPath();
      g.arc(0, 0, 0.356 * h, 0, 0.28);
      g.arc(0, 0, 0.126 * h, 0.28, 0, true);
      g.fill();
      g.rotate(Math.PI);
    }
    g.restore();
  }
}

// Soft oblique window light ties the new pieces to the existing floor.
// Match the display buffer so the full window light never needs resampling.
export const sunlightStart = 0.47;
export function afternoon(index: number, width: number) {
  return surface(width, width, (g) => {
    const offset = (((index * 7) % 9) - 4) * 0.023;
    const x0 = (offset - 0.06) * width;
    const beam = g.createLinearGradient(x0, 0, x0 + width * 0.66, width * 0.43);
    for (const [t, c] of [
      [0, '#59250817'],
      [0.21, '#4a260811'],
      [0.31, '#ffb95409'],
      [0.36, '#ffcc691f'],
      [0.42, '#fff2af46'],
      [0.465, '#ffdb8745'],
      [0.51, '#ffde850a'],
      [0.545, '#ffda7e04'],
      [0.615, '#ffe08c42'],
      [0.76, '#ffde8637'],
      [0.833, '#ffc65d0d'],
      [0.875, '#63380c0c'],
      [0.94, '#ffb84c13'],
      [1, '#ffdc7124'],
    ] as const)
      beam.addColorStop(t, c);
    g.fillStyle = beam;
    g.fillRect(0, 0, width, width);
    const shade = g.createRadialGradient(
      width * 0.77,
      width * 0.16,
      0,
      width * 0.77,
      width * 0.16,
      width,
    );
    shade.addColorStop(0, '#fff1a50c');
    shade.addColorStop(0.6, '#ffc15300');
    shade.addColorStop(1, '#46200437');
    g.fillStyle = shade;
    g.fillRect(0, 0, width, width);
  });
}
export function drawAfternoon(g: Ctx, sun: Surface, t: number) {
  g.save();
  g.globalAlpha = 0.72 * ease((t - sunlightStart) / 0.5);
  g.resetTransform();
  g.drawImage(sun, 0, 0);
  g.restore();
}
