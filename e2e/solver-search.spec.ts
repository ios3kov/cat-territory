import { test, expect } from '@playwright/test';
import { analyzePuzzle } from '../src/puzzleEngine';
import { countRegionSolutions } from '../src/regionSearch';
import { getLevel } from '../src/infiniteLevels';
import {
  analyzeLogicalPuzzle,
  getLogicalHint,
  type BoardCell,
} from '../src/logicalEngine';

// Independent pre-F14 row/column DFS. Its traversal defines the public
// analyzer's first solution and persisted searchNodes, including limit exits.
function reference(
  regions: number[][],
  limit = 2,
  required?: readonly [number, number],
) {
  const size = regions.length,
    columns = new Set<number>(),
    groups = new Set<number>(),
    placement: number[] = [];
  let count = 0,
    first: number[] | null = null,
    nodes = 0;
  function search(row: number, previous: number | null) {
    if (count >= limit) return;
    if (row === size) {
      count++;
      if (!first) first = [...placement];
      return;
    }
    for (let col = 0; col < size; col++) {
      if (required?.[0] === row && required[1] !== col) continue;
      const group = regions[row][col];
      if (columns.has(col) || groups.has(group)) continue;
      if (previous !== null && Math.abs(col - previous) <= 1) continue;
      nodes++;
      placement[row] = col;
      columns.add(col);
      groups.add(group);
      search(row + 1, col);
      columns.delete(col);
      groups.delete(group);
      if (count >= limit) return;
    }
  }
  search(0, null);
  return { solutionCount: count, firstSolution: first, searchNodes: nodes };
}

function forced(size: number) {
  const solution = [
    ...Array.from({ length: Math.ceil(size / 2) }, (_, index) => index * 2),
    ...Array.from(
      { length: Math.floor(size / 2) },
      (_, index) => index * 2 + 1,
    ),
  ];
  const regions = Array.from(
    { length: size },
    () => Array(size).fill(0) as number[],
  );
  for (let row = 1; row < size; row++) regions[row][solution[row]] = row;
  return regions;
}

function boards() {
  const result = [
    Array.from({ length: 4 }, (_, row) => Array(4).fill(row) as number[]),
    Array.from({ length: 4 }, () => Array(4).fill(0) as number[]),
    forced(5),
    forced(6),
    forced(10),
  ];
  let seed = 0x140014;
  for (const size of [4, 5, 6, 7])
    for (let sample = 0; sample < 8; sample++)
      result.push(
        Array.from({ length: size }, () =>
          Array.from({ length: size }, () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed % size;
          }),
        ),
      );
  return result;
}

test.describe('F14 solver equivalence', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium',
      'Pure solver suite runs once',
    );
  });

  test('public bitmasks preserve first solution, searchNodes and limit exits', () => {
    for (const regions of [[], [[0]], ...boards()])
      for (const limit of [0, 1, 2, 3]) {
        const actual = analyzePuzzle(regions, limit);
        expect({
          solutionCount: actual.solutionCount,
          firstSolution: actual.firstSolution,
          searchNodes: actual.searchNodes,
        }).toEqual(reference(regions, limit));
      }
  });

  test('public fallback preserves arbitrary region labels and large boards', () => {
    const base = forced(5);
    const cases = [
      base.map((row) => row.map((group) => 1000 + group * 32)),
      base.map((row) => row.map((group) => -group - 1)),
      base.map((row) => row.map((group) => group + 0.5)),
      base.map((row) => row.map((group) => (group === 0 ? NaN : group))),
      forced(31),
      forced(32),
      forced(33),
    ];
    for (const regions of cases)
      for (const limit of [0, 1, 2]) {
        const actual = analyzePuzzle(regions, limit);
        expect({
          solutionCount: actual.solutionCount,
          firstSolution: actual.firstSolution,
          searchNodes: actual.searchNodes,
        }).toEqual(reference(regions, limit));
      }
  });

  test('region ordering agrees on uniqueness and the unique solution', () => {
    for (const regions of boards())
      for (const limit of [0, 1, 2, 3]) {
        const expected = reference(regions, limit);
        const actual = countRegionSolutions(regions, limit);
        expect(actual.count).toBe(expected.solutionCount);
        if (!actual.count) expect(actual.first).toBeNull();
        else {
          const first = actual.first!;
          expect(new Set(first).size).toBe(regions.length);
          expect(new Set(first.map((col, row) => regions[row][col])).size).toBe(
            regions.length,
          );
          expect(
            first.every(
              (col, row) => row === 0 || Math.abs(col - first[row - 1]) > 1,
            ),
          ).toBe(true);
          if (limit > 1 && actual.count === 1)
            expect(first).toEqual(expected.firstSolution);
        }
      }
  });

  test('a search through the moved cell agrees with independent row traversal', () => {
    for (const regions of boards()) {
      const size = regions.length;
      for (let row = 0; row < size; row++)
        for (let col = 0; col < size; col++) {
          const required = [row, col] as const;
          const expected = reference(regions, 1, required);
          const actual = countRegionSolutions(regions, 1, required);
          expect(actual.count).toBe(expected.solutionCount);
          if (actual.first) expect(actual.first[row]).toBe(col);
        }
    }
  });

  test('reuse of a proven solution preserves difficulty and contradiction scoring', () => {
    for (const regions of [...boards(), getLevel(33).regions]) {
      const original = analyzeLogicalPuzzle(regions);
      for (const limit of [1, 2]) {
        const actual = analyzePuzzle(regions, limit);
        expect(actual.logicalSolved).toBe(original.solved);
        expect(actual.logicalScore).toBe(original.score);
        expect(actual.difficulty).toBe(original.difficulty);
      }
    }
  });

  test('hint arrays and mutable region matrices cannot leak between analyses', () => {
    const regions = structuredClone(getLevel(0).regions);
    const board = Array(regions.length ** 2).fill(0) as BoardCell[];
    const first = getLogicalHint(regions, board)!;
    const expected = structuredClone(first);
    first.highlight.reverse();
    first.focus?.splice(0);
    expect(getLogicalHint(regions, board)).toEqual(expected);
    for (const row of regions)
      for (let col = 0; col < row.length; col++)
        row[col] = regions.length - 1 - row[col];
    expect(getLogicalHint(regions, board)).toEqual(
      getLogicalHint(structuredClone(regions), board),
    );
  });
});
