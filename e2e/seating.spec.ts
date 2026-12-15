import { expect, test } from '@playwright/test';
import { decorate } from '../src/room/accents';
import { planJumps } from '../src/room/jumps';
import { artSize, planRoom } from '../src/room/plan';
import { levelData } from './helpers/generatedLevel';

function solved(number: number) {
  const index = number - 1;
  const { level, solutionCells } = levelData(index);
  const n = level.size;
  const board = Array(n * n).fill(0);
  for (const id of solutionCells) board[id] = 2;
  const plan = planRoom(n, index, board);
  const cats = planJumps(index, board, plan);
  return { index, n, board, plan, cats };
}

test('the black kitten on level 36 lands on the seat of the leather chair', () => {
  const { n, plan, cats, index, board } = solved(36);
  const chair = plan.find((p) => p.item === 'leather')!;
  const cat = cats.find((c) => c.id === n + 7)!;
  expect(chair.cells).toContain(cat.id);
  expect(decorate(chair, index, board)).toEqual([]);
  const dx = cat.col + 0.5 + cat.offset.x - chair.x;
  const dy = cat.row + 0.5 + cat.offset.y - chair.y;
  expect(Math.abs(dx)).toBeLessThan(0.25);
  expect(dy).toBeGreaterThan(0.15);
  expect(dy).toBeLessThan(0.48);
});

test('sofa cats rest on upholstery, with the armrests and pillows clear', () => {
  for (const number of [1, 3, 5, 8, 12, 24, 26, 29, 32]) {
    const { plan, cats, index, board } = solved(number);
    const seat = plan[0];
    const { width, height } = artSize(seat);
    const seated = cats.filter((c) => seat.cells.includes(c.id));
    expect(seated.length).toBeGreaterThan(0);
    for (const { col, row, offset } of seated) {
      const x = col + 0.5 + offset.x - seat.x;
      const y = row + 0.5 + offset.y - seat.y;
      expect(Math.abs(offset.x)).toBeLessThan(0.5);
      expect(Math.abs(offset.y)).toBeLessThan(0.5);
      expect(y).toBeGreaterThan(0);
      expect(Math.abs(x)).toBeLessThan(width / 2 - 0.7);
      for (const pillow of decorate(seat, index, board)) {
        const px = (pillow.x - 0.5) * width;
        const py = (pillow.y - 0.5) * height;
        expect(Math.hypot(px - x, py - y)).toBeGreaterThanOrEqual(
          0.49 + pillow.width * width * 0.6,
        );
      }
    }
  }
});

test('a blocked sectional gives way to the shorter sofa from the same set', () => {
  const solution = [2, 5, 3, 0, 6, 4, 7, 1];
  const n = solution.length;
  const board = Array(n * n).fill(0);
  solution.forEach((col, row) => {
    board[row * n + col] = 2;
  });
  for (const [index, expected] of [
    [2, 'moss'],
    [10, 'sunset'],
  ] as const) {
    const seat = planRoom(n, index, board)[0];
    expect(seat.item).toBe(expected);
    const back = seat.cells.filter((id) => Math.floor(id / n) === seat.y - 1);
    expect(back).toHaveLength(4);
    expect(back.every((id) => board[id] !== 2)).toBe(true);
  }
});

test('the candle on level 34 sits upright between the divider and the lamp', () => {
  const { plan, index, board } = solved(34);
  const shelf = plan.find((piece) => piece.item === 'shelf')!;
  const lamp = plan.find((piece) => piece.item === 'lamp')!;
  const candle = decorate(shelf, index, board).find(
    (detail) => detail.item === 'candle',
  )!;
  expect(lamp.cells).toEqual([shelf.cells[3]]);
  expect(candle.angle).toBe(0);
  expect(candle.x - candle.width / 2).toBeGreaterThan(0.52);
  expect(candle.x + candle.width / 2).toBeLessThan(0.73);
  expect(candle.y - candle.width).toBeGreaterThan(0.1);
  expect(candle.y + candle.width).toBeLessThan(0.43);
});

test('returning themes vary the furniture footprint and replay deterministically', () => {
  function layout(levelNumber: number) {
    const { plan } = solved(levelNumber);
    return plan
      .filter((piece) => piece.kind !== 'decor')
      .map(({ kind, x, y, w, h }) => [kind, x, y, w, h]);
  }
  for (const [first, second] of [
    [79, 91],
    [45, 93],
  ]) {
    const revisit = layout(second);
    expect(revisit).not.toEqual(layout(first));
    expect(layout(second)).toEqual(revisit);
  }
});
