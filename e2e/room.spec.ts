import { expect, test } from '@playwright/test';
import { castCats, decorate, puzzleCoats } from '../src/room/accents';
import { artSize, isTable, planRoom } from '../src/room/plan';
import { createTurns } from '../src/room/turns';
import { roomPixels } from '../src/room/stage';
import {
  followRoll,
  halfTurn,
  lightAt,
  tileTurn,
  waveEnd,
} from '../src/room/light';
import {
  duration,
  firstPeek,
  furnishedAt,
  jumpAt,
  lastMotionAt,
  planJumps,
  roomPose,
  roomTime,
  settledAt,
} from '../src/room/jumps';
import { levelData } from './helpers/generatedLevel';
import { rollYarn } from './helpers/slide';

test('the two faces of each tile share an edge on the entire turn', () => {
  for (let n = 4; n <= 10; n++) {
    for (let i = 0; i < n * n; i++) {
      const x = ((i % n) + 0.5) / n,
        y = (Math.floor(i / n) + 0.5) / n;
      const contact = lightAt(x, y);
      expect(tileTurn(0, contact)).toBe('puzzle');
      expect(tileTurn(waveEnd, contact)).toBe('floor');
      expect(lightAt(x + 0.5 / n, y)).toBeGreaterThan(contact);
      expect(lightAt(x, y - 0.5 / n)).toBeGreaterThan(contact);
    }
  }
  const at = 0.39;
  const samples = Array.from(
    { length: 99 },
    (_, i) => at + halfTurn * ((i + 1) / 50 - 1),
  );
  const motion = samples.map((t) => tileTurn(t, at));
  for (const pose of motion) {
    if (typeof pose === 'string') throw Error('Missing tile');
    const phi = (pose.turn * Math.PI) / 2,
      c = Math.cos(phi),
      s = Math.sin(phi);
    const width = (pose.frontScale * c) / (1 + 0.3 * pose.frontScale * s);
    const opposite = (pose.backScale * s) / (1 + 0.3 * pose.backScale * c);
    expect(width + pose.seam).toBeCloseTo(1, 8);
    expect(opposite).toBeCloseTo(pose.seam, 8);
  }
  expect(samples.reverse().map((t) => tileTurn(t, at))).toEqual(
    motion.reverse(),
  );
});

test('cats tuck inside their own cell before either face tilts', () => {
  for (const at of [
    lightAt(0.05, 0.95),
    lightAt(0.5, 0.5),
    lightAt(0.95, 0.05),
  ]) {
    const samples = Array.from({ length: 1001 }, (_, i) =>
      tileTurn(i / 1000, at, true),
    );
    let small = false,
      lifted = false,
      peeked = false;
    for (const pose of samples) {
      if (typeof pose === 'string') continue;
      if (pose.headScale > 0 && pose.headScale < 0.85) small = true;
      if (pose.headY < 0) peeked = true;
      if (pose.turn > 0) {
        lifted = true;
        expect(pose.headScale).toBe(0);
      }
      const angle = (Math.abs(pose.headTilt) * Math.PI) / 180;
      const halfHeight =
        0.46 *
        pose.headScale *
        (Math.sin(angle) + (250 / 270) * Math.cos(angle));
      expect(halfHeight + Math.abs(pose.headY - 1) * 0.009).toBeLessThan(0.5);
    }
    expect(peeked && small && lifted).toBe(true);
    expect(samples.reverse()).toEqual(
      Array.from({ length: 1001 }, (_, i) =>
        tileTurn((1000 - i) / 1000, at, true),
      ),
    );
  }
});

test('the ridge rises into the light and settles back into the floor', () => {
  const sample = (fraction: number) => {
    const pose = tileTurn(0.4 + (2 * fraction - 1) * halfTurn, 0.4);
    if (typeof pose === 'string') throw Error('Expected a rotating tile');
    return pose;
  };
  const start = sample(0.01),
    peak = sample(0.5),
    end = sample(0.99);
  expect(peak.height).toBeGreaterThan(1.1);
  expect(start.height).toBeCloseTo(1, 2);
  expect(end.height).toBeCloseTo(1, 2);
  expect(start.shade).toBeGreaterThan(peak.shade);
  expect(peak.shade).toBeGreaterThan(end.shade);
  expect(sample(0.38).glint).toBeGreaterThan(0.3);
  expect(end.glint).toBeCloseTo(0, 3);
});

test('room textures retain phone pixel density within the canvas budget', () => {
  expect(roomPixels(350, 3)).toBe(1050);
  expect(roomPixels(375, 2)).toBe(750);
  expect(roomPixels(512, 3)).toBe(1280);
});

test('scrubbing keeps the same tiles and only animates cells in the wave', () => {
  for (const n of [5, 6, 7, 8, 9, 10]) {
    let writes = 0;
    const cells = Array.from({ length: n * n }, (_, i) => {
      const style = new Map([
        ['--hue', 'region' + (i % n)],
        ['--fiber', i + '%'],
      ]);
      return {
        dataset: {} as Record<string, string>,
        querySelector: () => i % (n + 1) === 0,
        childElementCount: i % (n + 1) === 0 || i % 3 === 0 ? 1 : 0,
        style: {
          setProperty: (k: string, v: string) => {
            writes++;
            style.set(k, v);
          },
          removeProperty: (k: string) => style.delete(k),
        },
        values: style,
      };
    });
    const grid = { dataset: {}, querySelectorAll: () => cells };
    const turns = createTurns(grid as unknown as HTMLElement, n);
    const snapshot = () =>
      cells.map(({ dataset, values }) => [dataset.turn, ...values.entries()]);
    const original = snapshot();
    const firstContact = lightAt(0.5 / n, 1 - 0.5 / n) - halfTurn;
    turns.sync(firstContact * 0.5, false);
    expect(snapshot()).toEqual(original);
    turns.sync(0.01, false);
    expect(
      cells.filter((cell) => cell.dataset.turn).length,
    ).toBeLessThanOrEqual(1);
    writes = 0;
    turns.sync(0.33, false);
    const middle = snapshot();
    const moving = cells.filter((c) => c.dataset.turn === 'moving');
    const tokens = moving.filter((cell) => cell.childElementCount);
    expect(tokens.length).toBeLessThan(moving.length);
    expect(writes).toBeLessThanOrEqual(moving.length * 5 + tokens.length);
    for (const cell of moving) {
      expect(cell.values.get('--turn-front')).toContain(
        'perspective(333.333cqw)',
      );
      expect(cell.values.get('--turn-back')).toContain(
        'perspective(333.333cqw)',
      );
    }
    writes = 0;
    turns.sync(0.33, false);
    expect(writes).toBe(0);
    const states = new Set(cells.map((c) => c.dataset.turn));
    expect(states).toEqual(new Set([undefined, 'floor', 'moving']));
    for (const cell of cells) {
      expect(cell.values.has('--token-turn')).toBe(
        cell.dataset.turn === 'moving' && cell.childElementCount > 0,
      );
      for (const key of [
        '--turn-front',
        '--turn-back',
        '--shade',
        '--glint',
        '--lift',
      ])
        expect(cell.values.has(key)).toBe(cell.dataset.turn === 'moving');
    }
    turns.sync(1, false);
    expect(cells.every((c) => c.dataset.turn === 'floor')).toBe(true);
    turns.sync(0.33, false);
    expect(snapshot()).toEqual(middle);
    const late = moving.find((cell) => !cell.childElementCount)!;
    late.childElementCount = 1;
    writes = 0;
    turns.refreshMarks();
    expect(writes).toBe(1);
    const mark = late.values.get('--token-turn');
    expect(mark).toContain('translateX(');
    turns.sync(0.23, false);
    turns.sync(0.33, false);
    expect(late.values.get('--token-turn')).toBe(mark);
    turns.sync(0, false);
    expect(snapshot()).toEqual(original);
    turns.sync(0.4, true);
    expect(snapshot()).toEqual(original);
    turns.sync(0.7, true);
    expect(cells.every((c) => c.dataset.turn === 'floor')).toBe(true);
    turns.clear();
    expect(snapshot()).toEqual(original);
    expect(grid.dataset).toEqual({});
  }
});

test('a flick preserves intermediate positions and slow dragging is direct', () => {
  let value = 0;
  for (let i = 1; i <= 50; i++) {
    value = followRoll(value, i / 50, 20);
    expect(value).toBe(i / 50);
  }
  expect(followRoll(0.4, 0.12, 11)).toBe(0.12);
  for (const dt of [1000 / 120, 1000 / 60, 1000 / 30, 120]) {
    let progress = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 200 && progress < 1; i++) {
      progress = followRoll(progress, 1, dt);
      seen.add(Math.floor(progress * 20));
    }
    expect(seen.size).toBe(21);
    expect(progress).toBe(1);
  }
});

test('a held roll catches up after blocked frames and keeps the cats waiting', () => {
  const first = followRoll(0, 0.52, 8000, 0, 10);
  expect(first).toBe(0.046);
  const held = followRoll(first, 0.52, 560, 0, 570);
  expect(held).toBe(0.52);
  expect(followRoll(held, 0.9, 560, 0, 5)).toBeCloseTo(0.566);
  expect(followRoll(held, 1, 900, 0, 900)).toBe(1);
  expect(roomTime(1, null, false)).toBe(furnishedAt);
});

test('confirmed rolls catch up after stalled frames without counting idle time', () => {
  expect(followRoll(0, 0.9, 8000, 10)).toBe(0.046);
  expect(followRoll(0.05, 0.9, 720)).toBeCloseTo(0.096);
  expect(followRoll(0.05, 0.9, 720, 720)).toBe(0.9);
  expect(followRoll(0.9, 0, 720, 720)).toBe(0);
  for (const dt of [1000 / 120, 1000 / 60, 1000 / 30]) {
    expect(followRoll(0, 1, dt, dt)).toBe(followRoll(0, 1, dt));
  }
  let progress = 0;
  for (let t = 125; t <= 750; t += 125)
    progress = followRoll(progress, 1, 125, t);
  expect(progress).toBe(1);
});

test('room geometry respects each solved grid and varies by level', () => {
  const seen = new Set<string>(),
    catalog = new Set<string>(),
    coats = new Set<string>(),
    details = new Set<string>(),
    sizes = new Set<number>();
  for (let i = 0; i < 40; i++) {
    const { level, solutionCells } = levelData(i),
      n = level.size;
    sizes.add(n);
    const board = Array(n * n).fill(0);
    for (const cell of solutionCells) board[cell] = 2;
    const plan = planRoom(n, i, board);
    const covered = new Set(plan.flatMap((p) => p.cells));
    const furniture = plan.filter((p) => p.kind !== 'decor');
    const decor = plan.filter((p) => p.kind === 'decor');
    expect(furniture.length).toBeLessThanOrEqual(n < 6 ? 4 : n < 8 ? 5 : 6);
    expect(decor.length).toBeLessThanOrEqual(n < 7 ? 0 : n < 9 ? 1 : 2);
    if (i === 36)
      expect(decor.map((p) => p.item)).toEqual(['braid', 'succulent']);
    const reserved = new Set([
      ...solutionCells,
      ...furniture.flatMap((p) => p.cells),
    ]);
    for (const prop of decor) {
      expect([prop.w, prop.h, prop.cells.length]).toEqual([1, 1, 1]);
      const id = prop.cells[0];
      const x = id % n,
        y = Math.floor(id / n);
      // Verify against the original floor, with every cat and the rug reserved.
      const spacious = [
        [2, 3],
        [3, 2],
      ].some(([w, h]) => {
        for (let j = Math.max(0, y - h + 1); j <= Math.min(y, n - h); j++) {
          for (let k = Math.max(0, x - w + 1); k <= Math.min(x, n - w); k++) {
            if (
              Array.from(
                { length: w * h },
                (_, cell) => (j + Math.floor(cell / w)) * n + k + (cell % w),
              ).every((c) => !reserved.has(c))
            )
              return true;
          }
        }
        return false;
      });
      expect(spacious).toBe(true);
      expect(
        solutionCells.every(
          (c) => Math.abs((c % n) - x) + Math.abs(Math.floor(c / n) - y) > 1,
        ),
      ).toBe(true);
    }
    if (decor.length === 2)
      expect(
        Math.hypot(decor[0].x - decor[1].x, decor[0].y - decor[1].y),
      ).toBeGreaterThanOrEqual(4);
    expect(covered.size / (n * n)).toBeLessThanOrEqual(
      n <= 6 ? 0.74 : n === 7 ? 0.69 : 0.62,
    );
    expect(covered.size / (n * n)).toBeGreaterThan(0.42);
    expect(plan.filter((p) => p.kind === 'seat').length).toBeLessThanOrEqual(2);
    if (i === 38) {
      expect(plan.map((p) => p.item)).toContain('piano');
      expect(plan.filter((p) => p.kind === 'seat')).toHaveLength(1);
    }
    if (i === 37) {
      const records = plan.find((p) => p.item === 'records')!;
      expect([records.w, records.h]).toEqual([2, 1]);
      expect(records.y % 1).toBe(0.5);
      expect(records.cells[1]).toBe(records.cells[0] + 1);
    }
    const cast = castCats(i, n);
    expect(castCats(i, n)).toEqual(cast);
    expect(new Set(cast.map((c) => c.item)).size).toBe(n);
    const nextCast = new Set(castCats(i + 1, n).map((c) => c.item));
    expect(cast.some((c) => !nextCast.has(c.item))).toBe(true);
    for (const c of cast) {
      coats.add(c.item);
      const cos = Math.abs(Math.cos(c.angle)),
        sin = Math.abs(Math.sin(c.angle));
      expect(Math.max(c.w, c.h)).toBeCloseTo(0.84);
      expect(
        Math.max(c.w * cos + c.h * sin, c.h * cos + c.w * sin),
      ).toBeLessThan(1);
    }
    const tables = plan.filter((p) => isTable(p.item));
    for (const p of plan) {
      const { width, height } = artSize(p);
      expect(width).toBeLessThanOrEqual(p.w + 1e-8);
      expect(height).toBeLessThanOrEqual(p.h + 1e-8);
      // A short cabinet should occupy a single row, never straddle a seam.
      // Coffee tables are placed on a rug, where tile seams are covered.
      if ((p.kind === 'wood' || p.kind === 'plant') && !isTable(p.item)) {
        expect(height).toBeGreaterThanOrEqual(p.h * 0.78);
        expect(width).toBeGreaterThanOrEqual(p.w * 0.78);
        if (p.h === 1) expect(p.y % 1).toBe(0.5);
      }
      expect(p.w).toBeGreaterThanOrEqual(p.h);
      expect(p).not.toHaveProperty('quarter');
      expect(p).not.toHaveProperty('mirror');
      if (p.item === 'sectional') {
        const x = p.x - 3,
          y = p.y - 2;
        expect(p.cells).toContain((y + 3) * n + x + 5);
        expect(p.cells).not.toContain((y + 3) * n + x);
      }
    }
    expect(tables.length).toBeLessThanOrEqual(1);
    const carpet = plan.find((p) => p.kind === 'rug')!;
    for (const table of tables)
      expect(table.cells.every((c) => carpet.cells.includes(c))).toBe(true);
    const accents = plan.flatMap((p) => decorate(p, i, board));
    expect(accents.length).toBeGreaterThan(0);
    for (const a of accents) details.add(a.item);
    expect(
      planRoom(
        n,
        i,
        board.map((v) => v || 1),
      ),
    ).toEqual(plan);
    const signature = JSON.stringify(
      plan.map((piece) => [piece.item, piece.cells]),
    );
    expect(seen.has(signature)).toBe(false);
    seen.add(signature);
    expect(plan.filter((piece) => piece.kind === 'rug')).toHaveLength(1);
    expect(plan.filter((piece) => piece.kind === 'lamp')).toHaveLength(1);
    expect(plan[0].kind).toBe('seat');
    expect(new Set(plan.map((piece) => piece.item)).size).toBe(plan.length);
    const occupied = new Set<number>();
    for (const p of plan) {
      if (p.kind !== 'decor') catalog.add(p.item);
      const { w, h } = p;
      expect(
        [p.x - w / 2, p.y - h / 2, n - p.x - w / 2, n - p.y - h / 2].every(
          (v) => Number.isInteger(v) && v >= 0,
        ),
      ).toBe(true);
      expect(p.cells.length).toBe(
        p.item === 'sectional' ? 16 : p.item === 'shelf' ? 6 : w * h,
      );
      if (p.kind === 'rug') continue;
      expect(
        p.cells.every(
          (id) =>
            id >= 0 &&
            id < n * n &&
            (!occupied.has(id) ||
              (p.item === 'lamp' &&
                plan.some(
                  (unit) => unit.item === 'shelf' && unit.cells[3] === id,
                ))) &&
            (p.kind === 'seat' || board[id] !== 2),
        ),
      ).toBe(true);
      for (const id of p.cells) occupied.add(id);
    }
  }
  expect(sizes.size).toBe(6);
  expect(catalog.size).toBe(40);
  expect(coats.size).toBe(12);
  expect(details.size).toBe(16);
});

test('the cats jump onto the completed room and land in their solution cells', () => {
  expect(firstPeek).toBeGreaterThan(furnishedAt);
  for (let index = 0; index < 40; index++) {
    const { level, solutionCells } = levelData(index),
      n = level.size;
    const board = Array(n * n).fill(1);
    for (const id of solutionCells) board[id] = 2;
    const parts = planRoom(n, index, board);
    const jumps = planJumps(index, board, parts);
    expect(new Set(jumps.map((cat) => cat.id))).toEqual(new Set(solutionCells));
    expect(jumps.every((c, i) => !i || c.touch > jumps[i - 1].touch)).toBe(
      true,
    );
    if (parts[0].cells.some((id) => board[id] === 2))
      expect(parts[0].cells).toContain(jumps.at(-1)!.id);
    const faces = puzzleCoats(index, n);
    expect(new Set(faces).size).toBe(n);
    for (const c of jumps) {
      expect(c.face).toBe(faces[c.row]);
      expect(c.peek).toBeGreaterThanOrEqual(firstPeek);
      expect(settledAt(c)).toBeLessThanOrEqual(lastMotionAt);
      expect(jumpAt(c, lastMotionAt)).toEqual(jumpAt(c, duration));
      expect(jumpAt(c, settledAt(c))).toEqual(jumpAt(c, duration));
      expect(jumpAt(c, settledAt(c) - 1)!.tail).toBeLessThan(1);
      expect(jumpAt(c, furnishedAt)).toBeNull();
      const t = (c.launch + c.touch) / 2;
      const leap = jumpAt(c, t)!;
      expect(leap.z).toBeCloseTo(1);
      const continuous = [c.launch, c.touch, c.relax].every((boundary) => {
        const a = jumpAt(c, boundary - 0.01)!;
        const b = jumpAt(c, boundary + 0.01)!;
        return (Object.keys(a) as (keyof typeof a)[]).every(
          (k) => Math.abs(a[k] - b[k]) < 0.001,
        );
      });
      expect(continuous).toBe(true);
      const times = Array.from({ length: 115 }, (_, i) => c.peek + i * 10);
      expect(
        times.every((time) => {
          const p = jumpAt(c, time);
          return !p || Math.hypot(p.x, p.y) < 0.4;
        }),
      ).toBe(true);
      expect(jumpAt(c, duration - 16)?.turn).toBeCloseTo(0);
      expect(jumpAt(c, duration - 16)).toMatchObject({
        x: 0,
        y: 0,
        z: 0,
        scale: 1,
        opacity: 1,
        rest: 1,
        tail: 1,
        impact: 0,
      });
      expect(jumpAt(c, t)).toEqual(leap);
    }
  }
});

test('the slider can never start the cat clock before confirmation', () => {
  for (const progress of [0, 0.25, 0.8, 0.99, 1, 0.66, 0]) {
    expect(roomTime(progress, null, false)).toBe(furnishedAt * progress);
    expect(roomTime(progress, null, true)).toBe(progress ? furnishedAt : 0);
    if (progress < 1)
      expect(roomTime(progress, duration, false)).toBe(furnishedAt * progress);
  }
  expect(roomTime(1, 0, false)).toBe(furnishedAt);
  expect(roomTime(1, 105, false)).toBe(firstPeek);
  expect(roomTime(1, 700, false)).toBe(furnishedAt + 700);
  expect(roomTime(1, duration + 500, false)).toBe(duration);
  expect(roomTime(1, 0, true)).toBe(duration);
  expect(lastMotionAt).toBeLessThan(duration);
  expect(roomPose(firstPeek)).toBe(furnishedAt);
  expect(roomPose(firstPeek + 1)).toBe(firstPeek + 1);
  expect(roomPose(lastMotionAt - 1)).toBe(lastMotionAt - 1);
  expect(roomPose(lastMotionAt)).toBe(duration);
  expect(roomTime(1, lastMotionAt - furnishedAt, false)).toBe(lastMotionAt);
});

test('the slider controls the room, then releasing it starts the cats', async ({
  page,
}) => {
  const l = levelData(0);
  await page.goto('/');
  const grid = page.getByRole('grid');
  await expect(grid).toBeVisible();
  const room = page.locator('.room-reveal');
  await expect(room).toHaveCount(0);
  for (const id of l.solutionCells) {
    const cell = page.locator('[data-cell-index="' + id + '"]');
    await cell.press('c');
    await expect(cell.locator('.live-cat')).toHaveCount(1);
    await page.waitForTimeout(420);
  }
  await expect(room).toHaveAttribute('data-progress', '0');
  await expect(grid.locator('.live-cat')).toHaveCount(l.level.size);
  const original = await grid.boundingBox();
  expect(original).not.toBeNull();
  const checkGeometry = async () => {
    expect(await grid.boundingBox()).toEqual(original);
    expect(await room.boundingBox()).toEqual(original);
  };
  await checkGeometry();
  await page.waitForTimeout(duration);
  await expect(room).toHaveCSS('opacity', '0');
  const capture = () =>
    room.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const blank = await capture();
  const track = page.getByTestId('next-level-slide');
  const bounds = (await track.boundingBox())!;
  const thumb = (await page.locator('.slide-handle').boundingBox())!;
  const y = thumb.y + thumb.height / 2;
  const x = thumb.x + thumb.width / 2;
  const move = async (f: number) => {
    await page.mouse.move(x + (bounds.width - thumb.width) * f, y, {
      steps: 8,
    });
    await expect(room).toHaveAttribute(
      'data-progress',
      String(Math.round(100 * f)),
    );
    await checkGeometry();
    // The next field stays hidden above the clip until the explicit handoff.
    const layer = page.locator('.board-transition-new-layer');
    await expect(layer).toBeHidden();
    await expect(layer).toHaveCSS('overflow', 'hidden');
    const overhang = await layer.evaluate(
      (el) =>
        el.querySelector('.board-wrap')!.getBoundingClientRect().bottom -
        el.getBoundingClientRect().top,
    );
    expect(overhang).toBeLessThanOrEqual(0.5);
    await expect(layer).toHaveAttribute('aria-hidden', 'true');
  };
  await page.mouse.move(x, y);
  await page.mouse.down();
  await move(0.02);
  await expect(grid.locator('[data-turn]')).toHaveCount(0);
  await expect(grid.locator('.live-cat:visible')).toHaveCount(l.level.size);
  await move(0.35);
  const near = grid.locator(
    '[data-cell-index="' + l.level.size * (l.level.size - 1) + '"]',
  );
  const far = grid.locator('[data-cell-index="' + (l.level.size - 1) + '"]');
  await expect(near).toHaveAttribute('data-turn', 'floor');
  await expect(far).not.toHaveAttribute('data-turn');
  await expect(far.locator('.mark-x, .live-cat')).toBeVisible();
  await expect(grid.locator('.live-cat:visible').first()).toBeVisible();
  await move(0.5);
  await expect(grid).toHaveAttribute('data-rolling', 'true');
  const faces = await grid
    .locator('[data-turn="moving"]')
    .first()
    .evaluate((tile) =>
      ['::before', '::after'].map((selector) => {
        const style = getComputedStyle(tile, selector);
        return [style.transform, style.backgroundImage, style.boxShadow];
      }),
    );
  for (const [projection, light, shadow] of faces) {
    expect(projection).toContain('matrix3d');
    expect(light).toContain('linear-gradient');
    expect(shadow).not.toBe('none');
  }
  expect(faces[0][1]).not.toBe(faces[1][1]);
  const heads = grid.locator('.live-cat');
  const headsOpaque = () =>
    heads.evaluateAll((nodes) =>
      nodes.every((node) => getComputedStyle(node).opacity === '1'),
    );
  expect(await headsOpaque()).toBe(true);
  const middle = await capture();
  expect(middle !== blank).toBe(true);
  await page.waitForTimeout(450);
  expect((await capture()) === middle).toBe(true);
  await move(1);
  await expect(grid).toHaveAttribute('data-rolling', 'true');
  const end = await capture();
  expect(end !== middle).toBe(true);
  await expect(room).toHaveAttribute('data-arrivals', 'waiting');
  await page.waitForTimeout(duration - furnishedAt + 200);
  await expect(room).toHaveAttribute('data-arrivals', 'waiting');
  await expect(grid).toHaveAccessibleName(/^Puzzle level 1,/);
  expect((await capture()) === end).toBe(true);
  await move(0.5);
  await expect(grid).toHaveAttribute('data-rolling', 'true');
  expect((await capture()) === middle).toBe(true);
  await page.mouse.up();
  await expect(page.getByTestId('next-level-slide')).toHaveAttribute(
    'data-state',
    'idle',
  );
  await expect(room).toHaveAttribute('data-progress', '0');
  expect((await capture()) === blank).toBe(true);
  await expect(grid).not.toHaveAttribute('data-rolling', 'true');
  await expect(grid.locator('[data-turn]')).toHaveCount(0);
  await expect(grid.locator('.live-cat:visible')).toHaveCount(l.level.size);
  expect(await headsOpaque()).toBe(true);
  await expect(room).toHaveAttribute('data-arrivals', 'waiting');
  await rollYarn(page);
  const next = page.getByRole('button', { name: 'Next level', exact: true });
  await expect(track).toHaveAttribute('data-state', 'confirmed');
  await expect(next).toHaveCount(0);
  await expect(room).toHaveAttribute('data-arrivals', 'playing');
  await expect(room).toHaveAttribute('data-progress', '100');
  await expect(room).toHaveAttribute('data-arrivals', 'resting');
  await checkGeometry();
  expect((await capture()) === end).toBe(false);
  await expect(next).toBeVisible();
  const settled = await capture();
  await page.waitForTimeout(1600);
  await room.click({ force: true });
  await expect(grid).toHaveAccessibleName(/^Puzzle level 1,/);
  expect((await capture()) === settled).toBe(true);
  await next.click();
  await expect(room).toHaveCount(0);
  await expect(grid).toHaveCount(1);
  await expect(grid).toHaveAccessibleName(/^Puzzle level 2,/);
  await expect(grid.locator('.live-cat')).toHaveCount(0);
});
