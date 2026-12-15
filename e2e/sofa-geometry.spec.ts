import { expect, test } from '@playwright/test';
import { decorate } from '../src/room/accents';
import { artWidth, atlas, sofaBands } from '../src/room/atlas';
import { artSize, planRoom } from '../src/room/plan';
import { levelData } from './helpers/generatedLevel';

test('the two cushions meet at the centre and the arms keep their width', () => {
  // Locations in the source artwork, before the upholstery is fitted.
  for (const [item, seam, arm] of [
    ['spruce', 174, 54],
    ['moss', 256, 64],
  ] as const) {
    const [, , width, height] = atlas[item];
    let x = seam,
      end = arm;
    for (const [from, to, extra] of sofaBands[item] ?? []) {
      expect(from).toBeGreaterThanOrEqual(end);
      expect(to).toBeGreaterThan(from);
      expect(to <= seam || from >= seam).toBe(true);
      if (to <= seam) x += extra;
      end = to;
    }
    expect(end).toBeLessThanOrEqual(width - arm);
    expect(artWidth(item)).toBe(2 * height);
    expect(x).toBe(artWidth(item) / 2);
  }
});

test('outer cats are supported and throw pillows leave their landing clear', () => {
  for (const number of [3, 5, 8, 12, 17, 20, 24, 29, 32, 36]) {
    const index = number - 1;
    const { level, solutionCells } = levelData(index);
    const n = level.size;
    const board = Array(n * n).fill(0);
    for (const id of solutionCells) board[id] = 2;
    const seat = planRoom(n, index, board)[0];
    const { width, height } = artSize(seat);
    expect([width, height]).toEqual([4, 2]);
    for (const id of seat.cells.filter((cell) => board[cell] === 2)) {
      const x = (id % n) + 0.5 - seat.x;
      const y = Math.floor(id / n) + 0.5 - seat.y;
      expect(Math.abs(x) + 0.42).toBeLessThanOrEqual(width / 2);
      expect(Math.abs(y) + 0.42).toBeLessThanOrEqual(height / 2);
      for (const pillow of decorate(seat, index, board)) {
        const dx = (pillow.x - 0.5) * width - x;
        const dy = (pillow.y - 0.5) * height - y;
        expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(
          0.49 + pillow.width * width * 0.6,
        );
      }
    }
  }
});
