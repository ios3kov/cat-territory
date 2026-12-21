import { analyzeLogicalPuzzle, type Difficulty } from './logicalEngine';
export type { Difficulty } from './logicalEngine';
export type PuzzleAnalysis = {
  solutionCount: number;
  firstSolution: number[] | null;
  searchNodes: number;
  difficulty: Difficulty;
  logicalScore: number;
  logicalSolved: boolean;
};
export function analyzePuzzle(
  regions: number[][],
  solutionLimit = 2,
): PuzzleAnalysis {
  const size = regions.length;
  let solutionCount = 0,
    firstSolution: number[] | null = null,
    searchNodes = 0;
  const placement: number[] = [];
  const recordSolution = () => {
    solutionCount += 1;
    if (!firstSolution) firstSolution = [...placement];
  };
  const compact =
    size <= 31 &&
    regions.every(
      (row) =>
        row.length === size &&
        row.every(
          (group) => Number.isInteger(group) && group >= 0 && group < size,
        ),
    );
  if (compact) {
    // Preserve row/column traversal and increment at exactly the same accepted
    // placement as the Set search. searchNodes is persisted level metadata.
    const search = (
      row: number,
      previousCol: number,
      columns: number,
      groups: number,
    ) => {
      if (solutionCount >= solutionLimit) return;
      if (row === size) {
        recordSolution();
        return;
      }
      for (let col = 0; col < size; col++) {
        const column = 1 << col,
          group = 1 << regions[row][col];
        if (columns & column || groups & group) continue;
        if (previousCol >= 0 && Math.abs(col - previousCol) <= 1) continue;
        searchNodes++;
        placement[row] = col;
        search(row + 1, col, columns | column, groups | group);
        if (solutionCount >= solutionLimit) return;
      }
    };
    search(0, -1, 0, 0);
  } else {
    // Keep Set semantics for arbitrary region labels and boards beyond the
    // bitmask range; bitwise coercion would merge unrelated region IDs.
    const usedColumns = new Set<number>(),
      usedRegions = new Set<number>();
    const search = (row: number, previousCol: number | null) => {
      if (solutionCount >= solutionLimit) return;
      if (row === size) {
        recordSolution();
        return;
      }
      for (let col = 0; col < size; col += 1) {
        const region = regions[row][col];
        if (usedColumns.has(col) || usedRegions.has(region)) continue;
        if (previousCol !== null && Math.abs(col - previousCol) <= 1) continue;
        searchNodes += 1;
        placement[row] = col;
        usedColumns.add(col);
        usedRegions.add(region);
        search(row + 1, col);
        usedColumns.delete(col);
        usedRegions.delete(region);
        if (solutionCount >= solutionLimit) return;
      }
    };
    search(0, null);
  }
  // A limit of one stops at the first solution and cannot prove uniqueness.
  const logical = analyzeLogicalPuzzle(
    regions,
    compact && solutionLimit >= 2 && solutionCount === 1 ? firstSolution : null,
  );
  return {
    solutionCount,
    firstSolution,
    searchNodes,
    difficulty: logical.difficulty,
    logicalScore: logical.score,
    logicalSolved: logical.solved,
  };
}
