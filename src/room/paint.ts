import { artWidth, atlas, sofaBands, type Item } from './atlas';
import { planRoom, isTable, artSize } from './plan';
import { activity, afternoon, drawAfternoon, sunlightStart } from './details';
import { kitten } from './kitten';
import { planJumps, furnishedAt, duration, settledAt } from './jumps';
import { decorate, type Accent } from './accents';
import { lightAt, roomLight } from './light';
import {
  field,
  left,
  top,
  surface,
  textureCache,
  type Ctx,
  type Source as ImageSource,
  type Surface,
} from './stage';
const clamp = (t: number) => Math.min(1, Math.max(0, t));
function smooth(t: number) {
  const v = clamp(t);
  return v * v * (3 - 2 * v);
}
export { duration } from './jumps';

// Keep all layout measurements in design pixels. Only sample coordinates
// depend on the packed mobile texture.
function sprite(
  g: Ctx,
  img: ImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const u = img.width / 2048,
    v = img.height / 2392;
  g.drawImage(img, sx * u, sy * v, sw * u, sh * v, x, y, w, h);
}

// Bake integer-aligned strips once. Drawing each strip directly into the
// animated, scaled scene would expose hairline seams at fractional scales.
const seating = textureCache(2);
function sofa(image: ImageSource, item: Item) {
  const bands = sofaBands[item];
  if (!bands) return null;
  const [x, y, width, height] = atlas[item];
  return seating(image, item, () =>
    surface(artWidth(item), height, (ctx) => {
      let source = 0,
        dest = 0;
      const strip = (end: number, extra = 0) => {
        const length = end - source;
        sprite(
          ctx,
          image,
          x + source,
          y,
          length,
          height,
          dest,
          0,
          length + extra,
          height,
        );
        dest += length + extra;
        source = end;
      };
      for (const [from, to, extra] of bands) {
        strip(from);
        strip(to, extra);
      }
      strip(width);
    }),
  );
}

function round(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
function shine(g: Ctx, x: number, y: number, r: number, amount: number) {
  const light = g.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, 'rgba(255,222,113,' + amount + ')');
  light.addColorStop(1, 'rgba(255,151,39,0)');
  g.save();
  g.globalCompositeOperation = 'screen';
  g.fillStyle = light;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}

// A padded, low-resolution silhouette keeps occlusion attached to the moving object.
const shadeTexture = textureCache(48);
// Both shadow radii sample the same alpha mask. Keep the mask only while
// preparing this piece, never as an additional permanent texture.
function shadows(image: ImageSource, item: Item, ...radii: number[]) {
  let mask: Surface | undefined;
  const textures = radii.map((blur) =>
    shadeTexture(image, item + ':' + blur, () => {
      mask ??= silhouette(image, item);
      return bakeShadow(mask, blur);
    }),
  );
  if (mask) mask.width = 0;
  return textures;
}
function silhouette(image: ImageSource, item: Item) {
  const rect = crop(item);
  const seat = sofa(image, item);
  const w = artWidth(item),
    h = rect[3];
  // WebKit clips the blur to a cropped atlas rectangle. Include the
  // transparent margin in the source bitmap before casting the shadow.
  const pad = 12;
  return surface(w / 4 + pad * 2, h / 4 + pad * 2, (g) => {
    if (seat) g.drawImage(seat, pad, pad, w / 4, h / 4);
    else sprite(g, image, ...rect, pad, pad, w / 4, h / 4);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#351203';
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  });
}
function bakeShadow(mask: Surface, blur: number) {
  return surface(mask.width, mask.height, (g) => {
    g.shadowColor = '#351203';
    g.shadowBlur = blur;
    g.drawImage(mask, 0, 0);
  });
}

function drawRug(
  g: Ctx,
  img: ImageSource,
  item: Item,
  w: number,
  h: number,
  t: number,
  reverse: boolean,
  shade: Surface,
) {
  const roll = smooth(t);
  const edge = h * (roll - 0.5),
    radius = h * 0.061 * Math.sqrt(1 - roll);
  g.save();
  g.beginPath();
  g.rect(-w * 0.6, reverse ? -edge : -h * 0.62, w * 1.2, h * 0.62 + edge);
  g.clip();
  // Reuse the baked shadow as the clipping edge moves.
  const pad = (48 * w) / atlas[item][2];
  // These silhouettes already carry their blur. Use linear interpolation
  // for soft shadows only. Keep full detail on the original artwork.
  g.save();
  g.imageSmoothingQuality = 'medium';
  g.globalAlpha = 0.6;
  g.drawImage(
    shade,
    -w / 2 - pad,
    -h / 2 - pad + h * 0.018,
    w + 2 * pad,
    h + 2 * pad,
  );
  g.restore();
  sprite(g, img, ...crop(item), -w / 2, -h / 2, w, h);
  g.restore();
  if (radius < 0.3) return;
  const length =
    item === 'jute'
      ? w * Math.sqrt(Math.max(0, 1 - (roll * 2 - 1) ** 2))
      : w * 0.96;
  if (length < 1) return;
  const [sx, sy, sw, sh] = atlas[item];
  g.save();
  if (reverse) g.scale(1, -1);
  round(g, -length / 2, edge - radius * 1.62, length, radius * 2, radius);
  g.fillStyle = '#3e14074a';
  g.fill();
  round(g, -length / 2, edge - 2 * radius, length, radius * 2, radius);
  g.fillStyle = '#e6ad6a';
  g.fill();
  g.clip();
  const source = (1 - roll) * sh * 0.12;
  sprite(
    g,
    img,
    sx,
    sy + (reverse ? (1 - roll) * sh - source : sh * roll),
    sw,
    source,
    -length / 2,
    edge - 2 * radius,
    length,
    radius * 2,
  );
  const curl = g.createLinearGradient(0, edge - 2 * radius, 0, edge);
  curl.addColorStop(0, '#77330885');
  curl.addColorStop(0.28, '#fff3b881');
  curl.addColorStop(0.6, '#f3a7460a');
  curl.addColorStop(1, '#562604d9');
  g.fillStyle = curl;
  g.fillRect(-length / 2, edge - 2 * radius, length, radius * 2);
  g.restore();
}

function crop(item: Item): readonly [number, number, number, number] {
  return atlas[item];
}

// Reuse the bound book at a smaller scale. Bake the two lower volumes
// once so the thread can run backwards without re-painting their covers.
function bookPile(img: ImageSource) {
  return surface(176, 204, (g) => {
    for (const [x, y, cover] of [
      [1, 33, '#883c23'],
      [25, 16, '#c18136'],
    ] as const) {
      round(g, x, y, 149, 168, 7);
      g.fillStyle = cover;
      g.fill();
      round(g, x + 10, y + 135, 137, 27, 4);
      g.fillStyle = '#e7b878';
      g.fill();
      g.fillStyle = '#9b592c';
      g.fillRect(x + 11, y + 141, 135, 3);
    }
    g.shadowColor = '#35140188';
    g.shadowBlur = 9;
    g.shadowOffsetY = 6;
    sprite(g, img, ...atlas.novel, 7, 0, 133, 170);
  });
}

// Reflect motion in the shadow on every bounce, including the last fraction of a pixel.
function flight(u: number, bounce: number) {
  if (u < 1) return 1 - u * u;
  let time = u - 1;
  for (let impact = 0, r = bounce; impact < 3; impact++, r *= bounce) {
    if (time < 2 * r) return time * (2 * r - time);
    time -= 2 * r;
  }
  return 0;
}
type PaintedAccent = Accent & { shade: Surface };
function drawAccent(
  g: Ctx,
  img: ImageSource,
  d: PaintedAccent,
  w: number,
  h: number,
  elapsed: number,
) {
  const age = elapsed - d.after;
  if (age <= 0) return;
  const { item } = d;
  const wool = item.startsWith('wool');
  const pillow = item.endsWith('Pillow');
  const pages = item === 'album';
  const slide = item === 'radio' || item === 'novel';
  const sprout = item === 'flowers' || item === 'succulent';
  const t = clamp(
    age / (wool ? 494 : pages ? 505 : pillow ? 465 : sprout ? 475 : 392),
  );
  const travel = 1 - smooth(t / 0.79);
  const lift = flight(
    t * (wool ? 2.52 : 2.2),
    wool ? 0.44 : pillow ? 0.36 : 0.22,
  );
  const wobble = Math.sin(t * Math.PI * 3) * (1 - smooth(t));
  const side = d.x < 0.5 ? -1 : 1;
  const [, , sw, sh] = atlas[item];
  const width = d.width * w,
    height = (width * sh) / sw;
  const dz =
    width *
    (item === 'candle'
      ? 0.1
      : slide
        ? 0.084
        : wool
          ? 0.84
          : pillow
            ? 0.66
            : 0.39) *
    lift;
  const zoom = (0.48 + 0.52 * smooth(t / 0.48)) * (1 + lift * 0.12);
  const turn =
    side *
    (wool
      ? 2.85 * travel
      : pillow
        ? 0.68 * travel
        : sprout
          ? 0.344 * wobble
          : slide
            ? 0.29 * travel
            : 0.135 * travel);
  const shift =
    side * width * travel * (wool ? 0.92 : slide ? 0.72 : pillow ? 0.51 : 0.07);
  const squash =
    pillow || wool
      ? 0.112 *
        Math.sin((t - 0.455) * 17) *
        Math.exp(-Math.abs(t - 0.5) * 9) *
        (1 - smooth((t - 0.7) / 0.3))
      : 0;
  const rotation = item === 'candle' ? 0 : d.angle + turn;
  const pad = (48 * width) / sw;
  g.save();
  g.translate((d.x - 0.5) * w + shift, (d.y - 0.5) * h);
  const alpha = g.globalAlpha * smooth(t / 0.23);
  g.save();
  g.imageSmoothingQuality = 'medium';
  g.globalAlpha = alpha * (0.48 - 0.3 * lift);
  g.translate(-width * 0.022 - dz * 0.17, height * 0.045 + dz * 0.24);
  g.rotate(rotation);
  g.scale(zoom, zoom);
  g.drawImage(
    d.shade,
    -width / 2 - pad,
    -height / 2 - pad,
    width + pad * 2,
    height + pad * 2,
  );
  g.restore();
  g.globalAlpha = alpha;
  g.translate(0, -dz);
  g.rotate(rotation);
  g.scale(zoom * (1 + squash), zoom * (1 - squash));
  if (pages && t < 0.92) {
    const [sx, sy] = atlas[item];
    const spread = smooth((t - 0.25) / 0.67);
    const fold = Math.PI * (1 - spread);
    const half = width * 0.5;
    // Hinge the left page about the spine after the book lands.
    sprite(g, img, sx + sw / 2, sy, sw / 2, sh, 0, -height / 2, half, height);
    g.save();
    g.transform(Math.cos(fold), Math.sin(fold) * 0.34, 0, 1, 0, 0);
    if (spread >= 0.5)
      sprite(g, img, sx, sy, sw / 2, sh, -half, -height / 2, half, height);
    else {
      g.fillStyle = '#576542';
      round(g, -half, -height / 2, half, height, width * 0.033);
      g.fill();
      g.strokeStyle = '#d6a856';
      g.lineWidth = width * 0.012;
      g.strokeRect(-half * 0.89, -height * 0.426, half * 0.78, height * 0.85);
    }
    g.restore();
  } else sprite(g, img, ...crop(item), -width / 2, -height / 2, width, height);
  if (item === 'candle')
    shine(
      g,
      0,
      0,
      width * 0.66,
      smooth((t - 0.39) / 0.47) * (0.13 + 0.15 * (1 - t)),
    );
  if (item === 'coffee' && t > 0.44 && t < 1) {
    const v = (t - 0.44) / 0.56;
    g.globalAlpha = alpha * 0.59 * Math.sin(v * Math.PI);
    g.strokeStyle = '#fff2da';
    g.lineWidth = width * 0.042;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, -v * height * 0.48);
    g.bezierCurveTo(
      width * 0.21,
      -height * (0.1 + 0.48 * v),
      -width * 0.2,
      -height * (0.16 + 0.48 * v),
      0,
      -height * (0.28 + 0.48 * v),
    );
    g.stroke();
  }
  g.restore();
}

export function createPainter(
  g: Ctx,
  img: ImageSource,
  board: readonly number[],
  index: number,
  faces: ImageSource,
  freshBuffer = false,
) {
  const n = Math.sqrt(board.length),
    step = field / n;
  const px = g.canvas.width;
  const ratio = px / field;
  const light = roomLight(n);
  let windowLight: Surface | undefined;
  const parts = planRoom(n, index, board);
  // A piece opens only once the wave has reached its footprint.
  // Reserve a separate beat for the table on the laid rug.
  const span = 2880;
  const contact = (p: (typeof parts)[number]) =>
    Math.max(
      ...p.cells.map((id) =>
        lightAt(((id % n) + 0.5) / n, (Math.floor(id / n) + 0.5) / n),
      ),
    );
  const rug = parts.find((p) => p.kind === 'rug');
  const shelf = parts.find((p) => p.item === 'shelf');
  const carpetAt = rug ? contact(rug) + 0.034 : 0;
  const pieces = parts.map((p) => {
    const { item, kind } = p;
    const { width, height } = artSize(p);
    const onShelf = kind === 'lamp' && !!shelf;
    const fit = onShelf ? 0.82 : 1;
    const x = left + (p.x - (onShelf ? 0.17 : 0)) * step,
      y = top + (p.y + (onShelf ? 0.025 : 0)) * step;
    const depth = kind === 'seat' ? 55 : kind === 'wood' ? 42 : 20;
    const arrived = contact(p);
    const cue =
      kind === 'decor'
        ? arrived + 0.126
        : kind === 'rug'
          ? carpetAt
          : isTable(item)
            ? Math.max(arrived + 0.072, carpetAt + 0.163)
            : kind === 'lamp'
              ? onShelf
                ? Math.max(arrived, contact(shelf)) + 0.25
                : arrived + 0.106
              : kind === 'plant'
                ? arrived + 0.083
                : item === 'basket' || item === 'wicker'
                  ? arrived + 0.073
                  : arrived + 0.044;
    const delay = cue * span;
    const [far, near] =
      kind === 'rug' ? shadows(img, item, 12) : shadows(img, item, 12, 3);
    const length = kind === 'rug' ? 780 : kind === 'lamp' ? 560 : 1050;
    return {
      ...p,
      x,
      y,
      w: width * step * fit,
      h: height * step * fit,
      onShelf,
      depth,
      seat: sofa(img, item),
      pile: item === 'novel' ? bookPile(img) : null,
      delay,
      rate: Math.max(1, length / (span - delay)),
      accents: decorate(p, index, board).map((d) => ({
        ...d,
        shade: shadows(img, d.item, 4)[0],
      })),
      near,
      far,
    };
  });
  const footprint = surface(96, 96, (ctx) => {
    const fade = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    fade.addColorStop(0, 'rgba(56,18,3,.82)');
    fade.addColorStop(0.51, 'rgba(56,18,3,.43)');
    fade.addColorStop(1, 'rgba(56,18,3,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 96, 96);
  });
  const cats = planJumps(index, board, parts).map((c) => ({
    jump: c,
    cx: left + (c.col + 0.5 + c.offset.x) * step,
    cy: top + (c.row + 0.5 + c.offset.y) * step,
  }));
  // Only one 288 px working surface is needed, even for ten arrivals.
  const drawKitten = kitten(faces, footprint);
  function drawCat(ctx: Ctx, cat: (typeof cats)[number], time: number) {
    ctx.save();
    ctx.setTransform(ratio, 0, 0, ratio, -left * ratio, -top * ratio);
    ctx.translate(cat.cx, cat.cy);
    drawKitten(ctx, cat.jump, time, step);
    ctx.restore();
  }
  function drawPiece(g: Ctx, p: (typeof pieces)[number], ms: number) {
    const { item, kind, w, h, x, y, delay, depth } = p;
    const age = (ms - delay) * p.rate;
    const small = kind === 'decor';
    const u =
      age / (small ? 238 : kind === 'lamp' ? 275 : kind === 'seat' ? 375 : 328);
    if (u <= 0) return;
    if (kind === 'rug') {
      g.save();
      g.translate(x, y);
      drawRug(g, img, item, w, h, clamp(age / 780), index % 2 === 1, p.far);
      g.restore();
      return;
    }
    const bounce = kind === 'plant' ? 0.38 : kind === 'wood' ? 0.24 : 0.32;
    const z = flight(u, bounce),
      hop =
        (u < 1 ? smooth(u / 0.41) : 2) *
        z *
        (p.onShelf ? step * 0.14 : small ? step * 0.18 : 98 + depth * 0.55);
    const impact = Math.max(0, u - 1);
    const sway =
      impact < 1
        ? Math.sin(impact * 14) *
          Math.exp(-impact * 6) *
          (1 - smooth((impact - 0.7) / 0.3))
        : 0;
    // Lift the painted furniture vertically. Keep its front edge horizontal
    // throughout the bounce, with the shadow moving on the floor beneath.
    let zoom = smooth(u / 0.65) * (1 + hop * 0.00062 - 0.048 * sway);
    let lift = hop * 0.32;
    // A seat in the first row has little room above its backrest. Keep
    // both arms and its entire back on the board during the landing.
    if (kind === 'seat') {
      zoom = Math.min(
        zoom,
        (2 * Math.min(x - left, left + field - x)) / w,
        (2 * Math.min(y - top, top + field - y)) / h,
      );
      lift = Math.min(lift, Math.max(0, y - top - (h * zoom) / 2));
    }
    const alpha = smooth(u / 0.32);
    const pad = (48 * w) / artWidth(item),
      close = clamp(1 - hop / 96);
    const cast = kind === 'lamp' || small ? 0.4 : 1;
    g.save();
    g.translate(x - 5 * cast - hop * 0.23, y + 8 * cast + hop * 0.34);
    g.scale(zoom, zoom);
    g.imageSmoothingQuality = 'medium';
    g.globalAlpha = alpha * (0.52 - 0.25 * close);
    g.drawImage(p.far, -w / 2 - pad, -h / 2 - pad, w + 2 * pad, h + 2 * pad);
    g.globalAlpha = alpha * close * 0.79;
    if (p.near)
      g.drawImage(p.near, -w / 2 - pad, -h / 2 - pad, w + 2 * pad, h + 2 * pad);
    g.restore();
    g.save();
    g.translate(x, y - lift);
    g.scale(zoom, zoom);
    if (p.seat) g.drawImage(p.seat, -w / 2, -h / 2, w, h);
    else if (p.pile) g.drawImage(p.pile, -w * 0.55, -h / 2, w * 1.1, h);
    else sprite(g, img, ...crop(item), -w / 2, -h / 2, w, h);
    activity(g, item, w, h, age);
    for (const d of p.accents) drawAccent(g, img, d, w, h, age);
    g.restore();
    if (kind === 'lamp')
      shine(
        g,
        x,
        y - h * 0.16,
        w * 1.38,
        smooth((u - 0.84) / 0.35) *
          (0.08 + 0.19 * Math.exp(-(((u - 1.3) / 0.49) ** 2))),
      );
  }
  function drawRoom(ctx: Ctx, ms: number) {
    ctx.setTransform(ratio, 0, 0, ratio, -left * ratio, -top * ratio);
    light(ctx, ms / span);
    for (const p of pieces) if (p.kind === 'rug') drawPiece(ctx, p, ms);
    for (const p of pieces) if (p.kind !== 'rug') drawPiece(ctx, p, ms);
    if (ms / span > sunlightStart) {
      windowLight ??= afternoon(index, px);
      drawAfternoon(ctx, windowLight, ms / span);
    }
  }
  // Only these two full-size surfaces belong to this painter. Never resize
  // the display or a texture shared by other rooms.
  let furnished: Surface | undefined;
  let settled = 0;
  let previousTime = -1;
  function dropLight() {
    if (windowLight) windowLight.width = 0;
    windowLight = undefined;
  }
  function dropBackdrop() {
    if (furnished) furnished.width = 0;
    furnished = undefined;
    settled = 0;
  }
  function dispose() {
    dropLight();
    dropBackdrop();
    drawKitten.dispose();
  }
  function paint(time: number) {
    // A worker transfer clears the buffer even if its last reply was dropped.
    if (!freshBuffer && time === previousTime) return;
    if (time < previousTime && settled) dropBackdrop();
    previousTime = time;
    g.resetTransform();
    if (time < furnishedAt) {
      // Keep a short reverse scrub warm, but release both large surfaces
      // only on a deep rewind. Avoid churn around the light threshold.
      if (time <= (furnishedAt * sunlightStart) / 2) {
        dropLight();
        dropBackdrop();
      }
      if (!freshBuffer) g.clearRect(0, 0, px, px);
      if (time > 0) drawRoom(g, (time / furnishedAt) * span);
      else dispose();
      return;
    }
    // WebKit samples the room differently when painted straight to the
    // display. Use the same backdrop for replay, reload and reduced motion.
    furnished ??= surface(px, px, (ctx) => {
      ctx.imageSmoothingQuality = 'high';
      drawRoom(ctx, span);
    });
    if (time > furnishedAt) dropLight();
    // Fold only the settled prefix into the backdrop, preserving overlap order.
    while (settled < cats.length && time >= settledAt(cats[settled].jump)) {
      drawCat(furnished.getContext('2d')!, cats[settled], time);
      settled++;
    }
    // A local display still holds the previous pose. Replace all pixels,
    // including transparent ones, without clearing the field a second time.
    if (!freshBuffer) g.globalCompositeOperation = 'copy';
    try {
      g.drawImage(furnished, 0, 0);
    } finally {
      if (!freshBuffer) g.globalCompositeOperation = 'source-over';
    }
    for (let i = settled; i < cats.length; i++) {
      if (time <= cats[i].jump.peek) break;
      drawCat(g, cats[i], time);
    }
    if (time >= duration) dropBackdrop();
  }
  return Object.assign(paint, { dispose });
}
