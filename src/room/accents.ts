import { artWidth, atlas, coats, type Coat, type Detail } from './atlas';
import type { Piece } from './plan';
import { landing } from './landing';

// One cat per row. A fixed permutation keeps the same identities when scrubbing or resizing.
export function castCats(index: number, n: number) {
  // Rotate the available coats before shuffling so adjacent rooms always introduce new faces.
  const offset = (index * 5 + 10) % coats.length;
  const cast = [...coats.slice(offset), ...coats.slice(0, offset)].slice(0, n);
  let seed = Math.imul(index + 17, 0x9e3779b1);
  const random = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  for (let end = cast.length - 1; end > 0; end--) {
    const i = Math.floor(random() * (end + 1));
    [cast[i], cast[end]] = [cast[end], cast[i]];
  }
  return cast.map((item) => {
    const angle = (random() - 0.5) * 0.32;

    return { item, angle, mirror: random() < 0.5, w: 0.84, h: 0.84 };
  });
}

// The field atlas has ten faces. Reserve exact matches before assigning
// the remaining two possible coats a face that is still unused.
const faces: Coat[] = [
  'ginger',
  'tuxedo',
  'snow',
  'silver',
  'calico',
  'siamese',
  'apricot',
  'midnight',
  'patch',
  'tortie',
];
export function puzzleCoats(levelIndex: number, size: number) {
  const ids = castCats(levelIndex, size).map(({ item }) => faces.indexOf(item));
  const free = faces.map((_, i) => i).filter((i) => !ids.includes(i));
  return ids.map((i) => (i < 0 ? free.shift() : i));
}

export type Accent = {
  item: Detail;
  x: number;
  y: number;
  width: number;
  angle: number;
  after: number;
};
const tableSettings: readonly (readonly [Detail, Detail])[] = [
  ['succulent', 'novel'],
  ['coffee', 'album'],
  ['pot', 'coffee'],
  ['flowers', 'novel'],
  ['album', 'candle'],
  ['radio', 'succulent'],
  ['flowers', 'coffee'],
  ['novel', 'candle'],
];
const cushions = [
  'sprigPillow',
  'stripePillow',
  'roundPillow',
  'honeyPillow',
] as const;
const yarn = ['woolOchre', 'woolTeal', 'woolCream', 'woolCoral'] as const;

// Coordinates on the painted surface, in its original orientation.
export function decorate(p: Piece, index: number, board: readonly number[]) {
  const result: Accent[] = [];
  const add = (
    item: Detail,
    x: number,
    y: number,
    width: number,
    angle = 0,
    after = 320,
  ) => {
    result.push({ item, x, y, width, angle, after });
  };
  const style = index + 6;
  const [a, b] = tableSettings[style % tableSettings.length];
  const cushion = cushions[style % 4];
  function pillow(
    item: Detail,
    x: number,
    y: number,
    width: number,
    angle: number,
    after: number,
  ) {
    const n = Math.sqrt(board.length);
    const sw = artWidth(p.item),
      sh = atlas[p.item][3];
    const scale = Math.min(p.w / sw, p.h / sh);
    const cx = p.x + (x - 0.5) * sw * scale,
      cy = p.y + (y - 0.5) * sh * scale;
    const clearance = 0.49 + width * sw * scale * 0.6;
    // Keep both the initial target and the settled paws clear.
    for (const id of p.cells) {
      if (board[id] !== 2) continue;
      const col = id % n,
        row = Math.floor(id / n);
      const dx = col + 0.5 - cx,
        dy = row + 0.5 - cy;
      const offset = landing(p, col, row);
      if (
        Math.hypot(dx, dy) < clearance ||
        Math.hypot(dx + offset.x, dy + offset.y) < clearance
      )
        return false;
    }
    add(item, x, y, width, angle, after);
    return true;
  }
  switch (p.item) {
    case 'walnut':
    case 'oval':
    case 'cane': {
      const width = (item: Detail) =>
        item === 'album'
          ? 0.39
          : item === 'novel'
            ? 0.264
            : item === 'radio'
              ? 0.36
              : item === 'candle'
                ? 0.232
                : 0.302;
      const offset = p.item === 'oval' ? 0.308 : 0.263;
      const first = style % 2 === 0;
      add(
        a,
        offset,
        0.432,
        width(a),
        a === 'pot' ? 0.07 : -0.103,
        first ? 275 : 459,
      );
      add(
        b,
        1 - offset,
        0.463,
        width(b),
        b === 'novel' ? 0.177 : b === 'candle' ? 0 : 0.079,
        first ? 459 : 275,
      );
      break;
    }
    case 'bistro':
      add(a, 0.49, 0.436, a === 'album' ? 0.65 : 0.53, -0.12, 380);
      break;
    case 'shelf':
      // Leave the vertical book divider and the front lip clear.
      if (index % 2 === 0) add('radio', 0.6, 0.27, 0.175, 0, 481);
      else add('candle', 0.6, 0.27, 0.132, 0, 481);
      break;
    case 'wicker':
      add(yarn[style % 4], 0.35, 0.36, 0.374, -0.12, 180);
      add(yarn[(style + 1) % 4], 0.667, 0.44, 0.368, 0.56, 305);
      add(yarn[(style + 2) % 4], 0.414, 0.677, 0.373, -0.73, 445);
      break;
    case 'sectional':
      for (const x of [0.206, 0.49, 0.335]) {
        if (
          pillow(
            cushion === 'honeyPillow' ? 'stripePillow' : cushion,
            x,
            0.256,
            0.161,
            -0.198,
            441,
          )
        )
          break;
      }
      break;
    case 'chaise':
      pillow('sprigPillow', 0.753, 0.544, 0.187, 0.12, 385);
      break;
    case 'sienna':
      pillow('roundPillow', 0.68, 0.514, 0.194, -0.1, 343);
      break;
    case 'spruce':
      if (!pillow(cushion, 0.313, 0.554, 0.225, -0.213, 392))
        pillow(cushion, 0.32, 0.681, 0.19, -0.15, 392);
      if (!pillow(cushions[(style + 1) % 4], 0.687, 0.554, 0.214, 0.17, 568))
        pillow(cushions[(style + 1) % 4], 0.665, 0.462, 0.185, 0.172, 568);
      break;
    case 'linen':
    case 'sunset':
      if (!pillow(cushion, 0.251, 0.524, 0.27, -0.213, 392))
        pillow(cushion, 0.32, 0.681, 0.224, -0.15, 392);
      if (!pillow(cushions[(style + 1) % 4], 0.746, 0.545, 0.256, 0.17, 568))
        pillow(cushions[(style + 1) % 4], 0.665, 0.462, 0.221, 0.172, 568);
      break;
    case 'paprika':
      if (!pillow('sprigPillow', 0.253, 0.536, 0.25, -0.176, 440))
        pillow('sprigPillow', 0.633, 0.361, 0.203, -0.176, 440);
      break;
    case 'moss':
      pillow('stripePillow', 0.704, 0.536, 0.22, 0.19, 410);
      break;
    case 'leather':
    case 'cream':
    case 'teal':
    case 'chair':
      // An occupied armchair has only one usable cushion.
      if (!p.cells.some((id) => board[id] === 2))
        add(cushions[(style + 2) % 4], 0.459, 0.51, 0.482, -0.21, 403);
      break;
  }
  return result;
}
