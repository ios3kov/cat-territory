import { decorate } from './accents';
import { artWidth, atlas, type Furnishing, type Item } from './atlas';
type Pair = [number, number];
type Kind = 'seat' | 'wood' | 'plant' | 'rug' | 'lamp' | 'decor';
export type Piece = {
  item: Furnishing;
  kind: Kind;
  x: number;
  y: number;
  w: number;
  h: number;
  cells: number[];
};

// Use the same proportional fit in the renderer and grid checks.
export function artSize(p: Piece) {
  const { item, kind } = p;
  const sw = artWidth(item),
    sh = atlas[item][3];
  const padding =
    kind === 'decor'
      ? item === 'novel'
        ? 0.76
        : 0.85
      : item === 'lamp'
        ? 0.86
        : kind === 'rug'
          ? 0.974
          : kind === 'seat' || item === 'shelf'
            ? 1
            : 0.958;
  const scale = Math.min(p.w / sw, p.h / sh) * padding;

  return { width: sw * scale, height: sh * scale };
}
const footprint: Record<Furnishing, Pair> = {
  sectional: [6, 4],
  kilim: [4, 4],
  garden: [4, 4],
  jute: [4, 4],
  cream: [2, 2],
  pouf: [2, 2],
  teal: [2, 2],
  chair: [2, 2],
  cognac: [4, 2],
  paprika: [4, 2],
  moss: [4, 2],
  ottoman: [3, 2],
  shelf: [4, 2],
  books: [4, 2],
  tea: [4, 2],
  vinyl: [4, 2],
  table: [3, 2],
  plant: [2, 2],
  basket: [2, 2],
  lamp: [1, 1],
  succulent: [1, 1],
  flowers: [1, 1],
  novel: [1, 1],
  walnut: [3, 2],
  oval: [3, 2],
  cane: [3, 2],
  bistro: [2, 2],
  sunset: [4, 2],
  spruce: [4, 2],
  linen: [4, 2],
  poppy: [4, 4],
  botanic: [4, 4],
  leather: [2, 2],
  braid: [2, 2],
  wicker: [2, 2],
  piano: [4, 2],
  studio: [4, 2],
  sewing: [4, 2],
  records: [4, 2],
  throws: [4, 2],
  planter: [4, 2],
  chaise: [4, 2],
  sienna: [4, 2],
};

// A wide cabinet in a 3×2 slot was barely one tile high and straddled
// the seam. Reserve a full row for the small version, including when
// evaluating possible rug placements, and keep the painted aspect ratio.
const compactStation: Pair = [2, 1];

// One seating group and a single activity per room. The last column
// suggests a companion for that activity if there is space for one.
const interiors = [
  ['sunset', 'kilim', 'chair', 'walnut', 'planter', 'plant'],
  ['spruce', 'garden', 'leather', 'oval', 'books', 'leather'],
  ['linen', 'botanic', 'teal', 'cane', 'sewing', 'wicker'],
  ['paprika', 'jute', 'cream', 'tea', 'vinyl', 'records'],
  ['moss', 'poppy', 'leather', 'bistro', 'piano', 'plant'],
  ['cognac', 'garden', 'pouf', 'cane', 'studio', 'pouf'],
  ['spruce', 'poppy', 'cream', 'oval', 'throws', 'shelf'],
  ['linen', 'garden', 'braid', 'walnut', 'planter', 'braid'],
  ['sunset', 'jute', 'chair', 'table', 'sewing', 'basket'],
  ['moss', 'kilim', 'teal', 'walnut', 'piano', 'teal'],
  ['cognac', 'botanic', 'pouf', 'oval', 'records', 'ottoman'],
  ['paprika', 'kilim', 'braid', 'cane', 'studio', 'shelf'],
] as const;

// Order is a preference. Anything already on the floor or table is skipped.
const smallObjects = {
  sewing: ['braid', 'succulent', 'flowers'],
  piano: ['novel', 'pouf', 'flowers'],
  studio: ['flowers', 'novel', 'succulent'],
  planter: ['pouf', 'novel', 'flowers'],
  books: ['succulent', 'basket', 'pouf'],
  vinyl: ['braid', 'succulent', 'novel'],
  records: ['pouf', 'novel', 'flowers'],
  throws: ['basket', 'succulent', 'flowers'],
} as const;

// A candidate needs a full 2x3 or 3x2 patch of empty floor. Score only
// its two central squares. Overlapping patches favour the widest gaps.
function openFloor(
  n: number,
  board: readonly number[],
  plan: readonly Piece[],
) {
  const busy = new Set(plan.flatMap((p) => p.cells));
  const free = (id: number) => !busy.has(id) && board[id] !== 2;
  const score = new Map<number, number>();
  for (const [w, h] of [
    [2, 3],
    [3, 2],
  ]) {
    const stride = w === 3 ? 1 : n;
    const across = w === 3 ? n : 1;
    for (let row = 0; row <= n - h; row++) {
      for (let col = 0; col <= n - w; col++) {
        const a = row * n + col + stride,
          b = a + across;
        if (
          ![a, b].every(
            (id) => free(id - stride) && free(id) && free(id + stride),
          )
        )
          continue;
        for (const id of [a, b]) score.set(id, (score.get(id) ?? 0) + 1);
      }
    }
  }
  for (const [id, value] of score) {
    const x = id % n,
      y = Math.floor(id / n);
    let rank =
      value - (x === 0 || y === 0 || x === n - 1 || y === n - 1 ? 0.35 : 0);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      if (x + dx < 0 || x + dx >= n || y + dy < 0 || y + dy >= n) continue;
      const next = id + dx + dy * n;
      if (board[next] === 2) {
        rank = 0;
        break;
      }
      if (free(next)) rank += 0.5;
    }
    if (rank) score.set(id, rank);
    else score.delete(id);
  }
  return [...score.keys()].sort((a, b) => score.get(b)! - score.get(a)!);
}

export function isTable(item: Furnishing) {
  return ['tea', 'table', 'walnut', 'oval', 'cane', 'bistro'].includes(item);
}

// The painted front edge and baked highlights always face the same way.
// Place the original footprint without turning or reflecting the artwork.
function pieceAt(
  n: number,
  item: Furnishing,
  kind: Kind,
  x: number,
  y: number,
  [w, h]: Pair = footprint[item],
): Piece {
  const cells: number[] = [];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (item === 'sectional' && j >= 2 && i < 4) continue;
      if (item === 'shelf' && j === 1 && i >= 2) continue;
      cells.push((y + j) * n + x + i);
    }
  return { item, kind, x: x + w / 2, y: y + h / 2, w, h, cells };
}

export function planRoom(
  n: number,
  index: number,
  board: readonly number[],
): Piece[] {
  const theme = (index + 2) % interiors.length;
  const [sofa, carpet, chair, table, feature, companion] = interiors[theme];
  // After the introductory rooms, vary the preferred wall on alternate
  // passes through the same twelve themes. Replays keep the same layout.
  const cycle = Math.floor(index / interiors.length);
  const flip = cycle >= 4 ? cycle % 2 : 0;
  const side = (index + Math.floor(index / 6) + flip) % 2 === 0 ? 1 : -1;
  // A daybed replaces the sofa. It never competes with another large seat.
  const main =
    n >= 8 && theme === 7 ? 'chaise' : n >= 8 && theme === 10 ? 'sienna' : sofa;
  const rugSize =
    n <= 6 ? 3 : n <= 8 ? 4 : n === 10 && carpet === 'jute' ? 6 : 5;
  const plan: Piece[] = [];
  const occupied = new Set<number>(),
    rug = new Set<number>();
  const commit = (p: Piece) => {
    plan.push(p);
    for (const id of p.cells) (p.kind === 'rug' ? rug : occupied).add(id);
    return p;
  };
  const hasCat = (id: number) => board[id] === 2;
  const best = (items: Piece[], score: (p: Piece) => number) => {
    let choice: Piece | undefined,
      high = -Infinity;
    for (const p of items) {
      const v = score(p);
      if (v > high) {
        choice = p;
        high = v;
      }
    }
    return choice;
  };
  // Choose a shared axis, preferring seats under solved cats. Leave a
  // two-cell strip for the activity wherever there is enough space.
  const top = n >= 8 && [0, 2, 5, 6, 8, 11].includes(theme) ? 2 : 0;
  const margin = n - rugSize;
  const inset = n === 7 ? 0 : [0, 3, 7, 10].includes(theme) ? 1 : 2;
  const targetX =
    n <= 6
      ? [margin / 2, 0, margin][index % 3]
      : side > 0 && theme !== 4
        ? inset
        : margin - inset;
  // Small rooms can trade the sofa and rug positions without rotating a sprite.
  const daybed = main === 'chaise' || main === 'sienna';
  const rows = [top];
  if (!daybed) rows.push(1);
  if (n < 8) rows.push(n - 2);
  if (n === 5) rows.push(2);
  if (top === 2) rows.push(0);
  const backFree = (p: Piece) =>
    !p.cells.some((id) => hasCat(id) && Math.floor(id / n) === p.y - p.h / 2);
  function seatOptions(item: Furnishing) {
    const seats: Piece[] = [];
    for (const row of rows)
      for (let x = 0; x <= n - footprint[item][0]; x++)
        seats.push(pieceAt(n, item, 'seat', x, row));
    return daybed ? seats : seats.filter(backFree);
  }
  // If every long backrest would cover a kitten, use the short sofa
  // from the same set. Four-wide sofas always have a clear side on 8×8+.
  const corners =
    n >= 8 && [0, 4].includes(theme) ? seatOptions('sectional') : [];
  const sectional = corners.length > 0;
  const seats = sectional ? corners : seatOptions(main);
  const sw = footprint[sectional ? 'sectional' : main][0];
  const rx = Math.round(sectional ? Math.min(targetX, n - sw) : targetX);
  const center = rx + rugSize / 2;
  const couch = commit(
    best(seats, (p) => {
      const axis = p.x - (sectional ? 0.65 : 0);
      const row = p.y - p.h / 2;
      // Prefer a clear cushion over an armrest. On a five-cell board
      // the middle rows can only fit if the sofa overlaps the rug.
      const middle = p.cells.filter(
        (id) => hasCat(id) && Math.abs((id % n) + 0.5 - p.x) < p.w / 2 - 1,
      ).length;
      const crowding = n === 5 && row > 0 && row < n - 2 ? 3 : 0;
      return (
        -2.1 * Math.abs(axis - center) +
        middle * 2.75 -
        crowding -
        (row === top ? 0 : row < top ? 1.75 : 3.5) +
        (p.x === sw / 2 || p.x === n - sw / 2 ? 0.4 : 0)
      );
    })!,
  );
  const sofaTop = couch.y - couch.h / 2;
  const sofaCells = new Set(couch.cells);
  const below = sofaTop >= n - 3 && n < 8;
  const ry = below ? 0 : Math.min(n - rugSize, sofaTop + 2);
  const carpets: Piece[] = [];
  const preferred =
    n >= 8 && (theme === 4 || (table === 'tea' && n >= 9)) ? 'oval' : table;
  // Shift the rug at most one square to find an open spot near its centre.
  // A tabletop should not balance on the fringe or hide a cat.
  for (let x = Math.max(0, rx - 1); x <= Math.min(margin, rx + 1); x++) {
    for (let y = ry; y <= Math.min(margin, ry + (n >= 9 ? 1 : 0)); y++) {
      carpets.push(pieceAt(n, carpet, 'rug', x, y, [rugSize, rugSize]));
    }
  }
  const tables = options(preferred, 'wood');
  const stations = n >= 7 ? options(feature, 'wood') : [];
  const alcoves = n >= 7 ? options(feature, 'wood', false, compactStation) : [];
  const clearOf = (a: Piece, b: Piece) =>
    Math.abs(a.x - b.x) * 2 >= a.w + b.w ||
    Math.abs(a.y - b.y) * 2 >= a.h + b.h;
  const mat = commit(
    best(carpets, (p) => {
      const available = tables.filter(
        (t) =>
          Math.abs(t.x - p.x) <= (p.w - t.w) / 2 &&
          Math.abs(t.y - p.y) <= (p.h - t.h) / 2,
      );
      const closest = Math.min(
        2.5,
        ...available.map((t) => Math.hypot(t.x - p.x, t.y - p.y)),
      );
      const overlap = p.cells.filter((id) => occupied.has(id)).length;
      const workSpace = stations.some((t) => clearOf(p, t))
        ? 0.76
        : alcoves.some((t) => clearOf(p, t))
          ? 0
          : -5;
      return (
        workSpace -
        1.85 * closest -
        0.58 * Math.abs(p.x - center) -
        (sectional ? 2.1 : 0.97) * Math.abs(p.y - ry - rugSize / 2) -
        0.63 * Math.abs(p.x - (couch.x - (sectional ? 0.8 : 0))) +
        p.cells.filter((id) => hasCat(id) && !occupied.has(id)).length * 0.65 -
        (sectional ? 0.12 * Math.abs(overlap - 2) : 0)
      );
    })!,
  );
  function options(
    item: Furnishing,
    kind: Kind,
    onRug = false,
    size: Pair = footprint[item],
  ) {
    const candidates: Piece[] = [];
    const [w, h] = size;
    for (let y = 0; y <= n - h; y++)
      for (let x = 0; x <= n - w; x++) {
        const p = pieceAt(n, item, kind, x, y, size);
        if (
          p.cells.some(
            (id) =>
              occupied.has(id) ||
              (kind !== 'seat' && hasCat(id)) ||
              (onRug ? !rug.has(id) : rug.has(id)),
          )
        )
          continue;
        candidates.push(p);
      }
    return candidates;
  }
  const dist = (a: Piece, b: Piece) => Math.hypot(a.x - b.x, a.y - b.y);
  const contact = (p: Piece, set: Set<number>) =>
    p.cells.reduce(
      (total, id) =>
        total +
        Number(id % n > 0 && set.has(id - 1)) +
        Number(id % n < n - 1 && set.has(id + 1)) +
        Number(set.has(id - n)) +
        Number(set.has(id + n)),
      0,
    );
  // Prefer a real coffee table with space for a book and a drink.
  for (const choice of new Set([
    preferred,
    theme % 2 ? 'oval' : 'walnut',
    'bistro',
  ] as const)) {
    const target = best(
      options(choice, 'wood', true),
      (p) => -dist(p, mat) - 0.1 * dist(p, couch),
    );
    if (target) {
      commit(target);
      break;
    }
  }
  const outer = (p: Piece) =>
    Math.min(
      p.x - p.w / 2,
      p.y - p.h / 2,
      n - p.x - p.w / 2,
      n - p.y - p.h / 2,
    );
  // Count the union of the rug and furnishings. A table rests on the rug,
  // so it does not consume a second patch of the exposed puzzle.
  const capacity =
    Math.floor(n * n * (n <= 6 ? 0.74 : n === 7 ? 0.69 : 0.62)) - 1;
  function furnish(
    item: Furnishing,
    kind: Kind,
    x: number,
    y: number,
    compact = false,
  ) {
    const used = new Set([...occupied, ...rug]).size;
    const player = item === 'records' && plan.find((p) => p.item === 'vinyl');
    const fits = (p: Piece) =>
      used + p.cells.length <= capacity && (!player || dist(p, player) <= 3.65);
    let choices = options(item, kind).filter(fits);
    if (!choices.length && compact)
      choices = options(item, kind, false, compactStation).filter(fits);
    // Place a chair under a solved cat if possible, otherwise leave it empty.
    const armchair =
      kind === 'seat' && ['cream', 'leather', 'teal', 'chair'].includes(item);
    if (armchair) {
      const safe = choices.filter(backFree);
      const occupied = safe.filter((p) => p.cells.some(hasCat));
      choices = occupied.length ? occupied : safe;
    }
    const pick = best(choices, (p) => {
      const near = contact(p, rug);
      const cats = p.cells.filter(hasCat).length;
      return (
        -Math.hypot(p.x - x, p.y - y) +
        cats * 2.3 +
        (armchair && contact(p, sofaCells) ? 1.75 : 0) +
        Math.min(near, 3) * (kind === 'seat' ? 0.65 : -0.22) +
        (outer(p) === 0 ? 0.45 : 0)
      );
    });
    return pick ? commit(pick) : undefined;
  }
  const west = mat.x > n / 2 || (mat.x === n / 2 && side === 1);
  const wing = west ? 1 : n - 1,
    far = n - wing;
  const featureY = sofaTop === 2 || below ? 1 : n - 1;
  const work =
    n >= 7
      ? furnish(
          feature,
          feature === 'planter' ? 'plant' : 'wood',
          wing,
          featureY,
          true,
        )
      : undefined;
  if (n >= 6 && !work) {
    if (n === 6 && theme === 11) furnish('wicker', 'wood', wing, mat.y);
    else furnish(chair, 'seat', wing, mat.y);
  } else if (work && n >= 8) {
    switch (companion) {
      case 'leather':
      case 'teal':
      case 'braid':
      case 'pouf':
      case 'ottoman':
        furnish(companion, 'seat', wing, mat.y);
        break;
      case 'wicker':
      case 'basket':
        furnish(companion, 'wood', work.x, work.y);
        break;
      case 'plant':
        furnish(companion, 'plant', work.x < n / 2 ? n - 1 : 1, n - 1);
        break;
      case 'records':
      case 'shelf':
        // Keep a listening chair instead of stacking two miniature consoles.
        if (
          (companion === 'records' && work.h === 1) ||
          !furnish(
            companion,
            'wood',
            companion === 'records' ? work.x : far,
            companion === 'records' ? work.y : featureY,
            companion === 'records',
          )
        )
          furnish(chair, 'seat', wing, mat.y);
        break;
    }
  }
  const shelf = plan.find((p) => p.item === 'shelf');
  if (shelf) {
    const id = shelf.cells[3];
    commit(pieceAt(n, 'lamp', 'lamp', id % n, Math.floor(id / n)));
  } else {
    // Put the reading light beside a real seat. A small room can also
    // use an open rug corner when the perimeter is completely occupied.
    const lights = options('lamp', 'lamp');
    const reader = plan.find((p) => p.kind === 'seat' && p !== couch) ?? couch;
    const lamp = best(
      lights.length ? lights : options('lamp', 'lamp', true),
      (p) =>
        -dist(p, reader) -
        (reader.item === 'sectional'
          ? Math.abs(p.y - (reader.y - 1.5)) * 1.45
          : 0) +
        0.4 * contact(p, occupied) +
        (outer(p) === 0 ? 0.52 : 0),
    );
    if (lamp) commit(lamp);
  }
  // Complete the big pieces and the reading lamp first. The final touches
  // never participate in sofa, table, rug or cat placement.
  const limit = Math.min(
    n >= 9 ? 2 : 1,
    capacity + 1 - new Set([...occupied, ...rug]).size,
  );
  if (n < 7 || limit < 1) return plan;
  const gaps = openFloor(n, board, plan);
  if (!gaps.length) return plan;
  const used = new Set<Item>(plan.map((p) => p.item));
  // These props are already painted into their parent sprites.
  if (used.has('table')) used.add('succulent');
  if (used.has('table') || used.has('tea')) used.add('novel');
  if (used.has('braid')) used.add('pouf');
  if (used.has('wicker')) used.add('basket');
  for (const p of plan) {
    if (isTable(p.item))
      for (const d of decorate(p, index, board)) used.add(d.item);
  }
  const choices = smallObjects[feature].filter((item) => !used.has(item));
  const placed: Piece[] = [];
  for (const id of gaps) {
    const item = choices[placed.length];
    if (!item || placed.length >= limit) break;
    const p = pieceAt(n, item, 'decor', id % n, Math.floor(id / n), [1, 1]);
    if (placed.some((other) => dist(other, p) < 4)) continue;
    placed.push(commit(p));
  }
  return plan;
}
