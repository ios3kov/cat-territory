import { surface, type Ctx, type Source, type Surface } from './stage';
import { jumpAt, type Jump, type Motion } from './jumps';

type Point = [number, number];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Pigments follow the exact face used by the puzzle, including alternate casts.
const coats = [
  ['#ec8b31', '#b35520', '#fff0ce'],
  ['#463437', '#2c2123', '#fff2db'],
  ['#f5c995', '#e4aa71', '#fff2d6'],
  ['#978684', '#584645', '#fff2dd'],
  ['#f8d7a9', '#aa5824', '#fff0d5'],
  ['#deb88c', '#70402d', '#663627'],
  ['#eaa457', '#ba6122', '#fff3de'],
  ['#473634', '#26191a', '#65504c'],
  ['#c1aca1', '#584140', '#fff4df'],
  ['#bf855c', '#74412d', '#ffe2b7'],
];

// The nap is identical on every pigment. Build its 1,250 fibres once.
let nap: Path2D[] | undefined;
function furPaths() {
  let seed = 92;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  return Array.from({ length: 2 }, () => {
    const path = new Path2D();
    for (let i = 0; i < 625; i++)
      path.rect(random() * 96, random() * 96, 1, 1.65);
    return path;
  });
}
function bead(color: string, striped?: string) {
  return surface(96, 96, (g) => {
    g.beginPath();
    g.arc(48, 48, 47, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = color;
    g.fillRect(0, 0, 96, 96);
    if (striped) {
      g.fillStyle = striped;
      for (const y of [24, 47, 70])
        for (const side of [-1, 1]) {
          g.beginPath();
          g.moveTo(48 + side * 50, y - 11);
          g.quadraticCurveTo(48 + side * 5, y, 48 + side * 50, y + 5);
          g.fill();
        }
    }
    const l = g.createRadialGradient(30, 19, 3, 44, 43, 52);
    l.addColorStop(0, '#ffffed91');
    l.addColorStop(0.58, '#fff8ea11');
    l.addColorStop(0.78, '#71381321');
    l.addColorStop(1, '#421600a6');
    g.fillStyle = l;
    g.fillRect(0, 0, 96, 96);
    // A fine nap in the local coordinates of the coat.
    nap ??= furPaths();
    g.fillStyle = '#fff7da3b';
    g.fill(nap[0]);
    g.fillStyle = '#33130226';
    g.fill(nap[1]);
  });
}
const cache = new Map<string, Surface>();
function material(color: string, stripes?: string) {
  const id = color + (stripes ?? '');
  if (!cache.has(id)) cache.set(id, bead(color, stripes));
  return cache.get(id)!;
}
function spot(g: Ctx, img: Source, x: number, y: number, rx: number, ry = rx) {
  g.drawImage(img, x - rx, y - ry, rx * 2, ry * 2);
}

type Rest = {
  hips: Point;
  chin: Point;
  front: Point;
  back: Point;
  tip: Point;
  bend: Point;
  tilt: number;
};
const poses: Record<Jump['resting'], Rest> = {
  loaf: {
    hips: [0, -11],
    chin: [0, 8],
    front: [10, 28],
    back: [14, -8],
    tip: [27, 13],
    bend: [44, -28],
    tilt: 0.04,
  },
  stretch: {
    hips: [0, -14],
    chin: [0, 2],
    front: [11, 34],
    back: [12, -14],
    tip: [-23, -31],
    bend: [5, -43],
    tilt: -0.04,
  },
  sit: {
    hips: [0, 15],
    chin: [-2, -14],
    front: [7, 31],
    back: [17, 27],
    tip: [32, 3],
    bend: [42, 34],
    tilt: 0.1,
  },
  curl: {
    hips: [10, -3],
    chin: [-12, -7],
    front: [4, 13],
    back: [7, 9],
    tip: [-21, 24],
    bend: [18, 49],
    tilt: -0.46,
  },
  belly: {
    hips: [0, 12],
    chin: [-3, -15],
    front: [22, 1],
    back: [13, 28],
    tip: [-26, 28],
    bend: [5, 44],
    tilt: -0.22,
  },
};

// Resolve pigment and the 26 tail brushes once per coat instead of on
// every pose. All brushes refer to the existing shared material surfaces.
function brushes(face: number) {
  const [fur, dark, cream] = coats[face];
  const body = material(fur, [0, 3, 9].includes(face) ? dark : undefined);
  const limb = material(fur),
    paw = material(cream),
    stripe = material(dark);
  const tip = [0, 2, 3, 6, 9].includes(face) ? paw : stripe;
  const tailBrushes = Array.from({ length: 26 }, (_, i) =>
    i > 20 ? tip : i % 10 < 3 ? stripe : limb,
  );
  return { body, limb, paw, tailBrushes };
}
const palettes: ReturnType<typeof brushes>[] = [];
function drawKitten(g: Ctx, c: Jump, m: Motion, heads: Source) {
  const { impact, reach, rest, crouch, z, rear } = m;
  const shape = poses[c.resting];
  const { body, limb, paw, tailBrushes } = (palettes[c.face] ??= brushes(
    c.face,
  ));
  const high = z * 12,
    headHeight = z * 13;
  const hx = mix(0, shape.hips[0], rest);
  const hy =
    mix(
      -12 - 6 * z + 5 * crouch + 5 * impact - 4 * (1 - rear) * m.flight,
      shape.hips[1],
      rest,
    ) - high;
  const fx = mix(0, shape.chin[0], rest);
  const fy =
    mix(5 + 4 * crouch - 1.5 * reach + 5.6 * impact, shape.chin[1], rest) -
    headHeight;
  // The tail trails the pelvis along a quadratic arc. Successive joints
  // lag progressively, so the tip is the last part to lose momentum.
  const motion = Math.sin(m.flight * Math.PI * 2) * (1 - m.tail);
  const tx = mix(16 + motion * 7, shape.tip[0], m.tail);
  const ty = mix(-34 + 5 * impact, shape.tip[1], m.tail) - high;
  const bx = mix(2 - 10 * z, shape.bend[0], m.tail);
  const by = mix(-33, shape.bend[1], m.tail) - high;
  const belly = c.resting === 'belly' ? rest : 0;
  const curl = c.resting === 'curl' ? rest : 0;
  function tail() {
    for (let i = 0; i <= 25; i++) {
      const t = i / 25,
        u = 1 - t;
      const x = u * u * hx + 2 * u * t * bx + t * t * tx;
      const y = u * u * hy + 2 * u * t * by + t * t * ty;
      spot(g, tailBrushes[i], x, y, 6.6 + 0.68 * t);
    }
  }
  if (c.resting !== 'curl') tail();
  for (const side of [-1, 1]) {
    const x = mix(side * (13 + 4 * reach), shape.back[0] * side + hx, rest);
    const y = mix(hy - 2 - 5 * z, shape.back[1], rest);
    spot(g, limb, x, y, 9, 9.6);
  }
  spot(
    g,
    body,
    hx,
    hy,
    22 + 1.5 * impact,
    22 - 3 * crouch + 2 * z - 2 * impact,
  );
  const chestX = mix(hx, fx, 0.58),
    chestY = mix(hy, fy, 0.58);
  spot(g, limb, chestX, chestY, 19, 20);
  spot(g, paw, chestX, chestY + 4, 14 + belly, 15);
  const feet: Point[] = [];
  for (const side of [-1, 1]) {
    const x = side * mix(11 + 5 * reach, shape.front[0], rest) - curl * 12;
    // Keep both forepaws planted through shoulder compression.
    const y = mix(28 + 3.5 * reach - 3 * crouch, shape.front[1], rest) - z * 12;
    const shoulderX = chestX + 12 * side;
    const shoulderY = chestY + 6;
    const angle = Math.atan2(y - shoulderY, x - shoulderX);
    g.save();
    g.translate((shoulderX + x) / 2, (shoulderY + y) / 2);
    g.rotate(angle);
    spot(g, limb, 0, 0, 5 + Math.hypot(x - shoulderX, y - shoulderY) / 2, 7.4);
    g.restore();
    feet.push([x, y]);
  }
  if (c.resting === 'curl') tail();
  // Rigid head, pivot at the neck. The face never changes at touch-down.
  g.save();
  g.translate(fx, fy);
  g.rotate(
    shape.tilt * rest +
      0.095 * Math.sin(m.flight * 2 * Math.PI) -
      0.055 * impact,
  );
  const row = c.face < 5 ? 0 : 1,
    col = c.face % 5;
  const ratio = heads.width / 940;
  const w = mix(54, c.resting === 'curl' ? 49 : 55, rest);
  const x = [15, 204, 386, 568, 748][col];
  g.drawImage(
    heads,
    x * ratio,
    (row ? 210 : 35) * ratio,
    181 * ratio,
    174 * ratio,
    -w / 2,
    -w * 0.47,
    w,
    w * 0.94,
  );
  g.restore();
  for (const [x, y] of feet) {
    spot(g, paw, x, y, 7.5 + impact, 7 + reach);
    const pads = Math.max(reach, belly);
    g.save();
    g.globalAlpha *= 1 - pads;
    for (const d of [-3.6, 0, 3.6]) spot(g, paw, x + d, y + 2.7, 3.15, 3.8);
    g.restore();
    if (pads > 0.001) {
      g.save();
      g.globalAlpha *= pads;
      spot(g, material('#ee998b'), x, y + 1, 3.4, 2.8);
      for (const offset of [-3, 0, 3])
        spot(
          g,
          material('#f2a298'),
          x + offset,
          y - 3.1 + Math.abs(offset) * 0.24,
          1.18,
        );
      g.restore();
    }
  }
  if (belly > 0)
    for (const side of [-1, 1]) {
      g.save();
      g.globalAlpha *= belly;
      spot(g, paw, hx + side * 13, hy + 15, 8);
      spot(g, material('#ef9c8c'), hx + side * 13, hy + 15, 3.6);
      g.restore();
    }
}

export function kitten(heads: Source, shadow: Source) {
  let frame: Surface | undefined;
  function dispose() {
    if (frame) frame.width = 0;
    frame = undefined;
  }
  function draw(g: Ctx, c: Jump, time: number, step: number) {
    const m = jumpAt(c, time);
    if (!m) return;
    const { x, y, z, scale, turn, opacity } = m;
    g.save();
    g.translate(x * step, y * step);
    g.imageSmoothingQuality = 'medium';
    g.globalAlpha = opacity * (0.94 - 0.54 * z);
    spot(
      g,
      shadow,
      0,
      step * (0.036 + 0.051 * z),
      step * (0.45 + 0.05 * z),
      step * (0.43 + 0.03 * z),
    );
    g.globalAlpha = opacity;
    g.rotate(c.angle + turn);
    const unit = step * 0.01 * scale;
    g.scale(c.mirror ? -unit : unit, unit);
    // Add compact contact directly beneath the feet and weight-bearing
    // haunches. The broad floor shadow remains below the airborne cat.
    if (c.soft && z < 0.85) {
      const shape = poses[c.resting];
      const curl = c.resting === 'curl' ? m.rest : 0;
      const x = mix(11, shape.front[0], m.rest);
      const y = mix(28, shape.front[1], m.rest);
      g.globalAlpha *= 1 - z / 0.85;
      spot(g, shadow, 0, mix(7, shape.hips[1], m.rest) + 8, 35, 25);
      if (c.resting !== 'belly' || m.rest < 1) {
        if (c.resting === 'belly') g.globalAlpha *= 1 - m.rest;
        for (const sign of [-1, 1])
          spot(g, shadow, x * sign - 12 * curl, y + 6, 13, 6);
      }
      g.globalAlpha = opacity;
    }
    // A single sampling path prevents a sharpness change on the final frame.
    frame ??= surface(288, 288, (ctx) => {
      ctx.imageSmoothingQuality = 'high';
    });
    const ctx = frame.getContext('2d')!;
    ctx.setTransform(2.4, 0, 0, 2.4, 144, 144);
    ctx.clearRect(-60, -60, 120, 120);
    drawKitten(ctx, c, m, heads);
    g.imageSmoothingQuality = 'high';
    g.drawImage(frame, -60, -60, 120, 120);
    g.restore();
    // WebKit samples a reused source differently when several final poses
    // land in one frame on reload. Retire its pixels once the tail stops.
    if (m.tail === 1) dispose();
  }
  return Object.assign(draw, { dispose });
}
