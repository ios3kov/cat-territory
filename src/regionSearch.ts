// Generator-only uniqueness search. Its boards use contiguous region IDs and
// at most ten rows. The public analyzer retains its general Set fallback.
export function countRegionSolutions(
  regions: number[][],
  limit = 2,
  required?: readonly [row: number, col: number],
): { count: number; first: number[] | null } {
  const size = regions.length,
    all = (1 << size) - 1,
    placement = Array<number>(size).fill(-1),
    cells = Array.from({ length: size }, () => [] as number[]);
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++)
      cells[regions[row][col]].push(row * size + col);
  let count = 0,
    first: number[] | null = null;
  const available = (cell: number, rows: number, columns: number) => {
    const row = Math.floor(cell / size),
      col = cell % size;
    return (
      !(rows & (1 << row)) &&
      !(columns & (1 << col)) &&
      (row === 0 ||
        placement[row - 1] < 0 ||
        Math.abs(col - placement[row - 1]) > 1) &&
      (row === size - 1 ||
        placement[row + 1] < 0 ||
        Math.abs(col - placement[row + 1]) > 1)
    );
  };
  const search = (rows: number, columns: number, groups: number) => {
    if (count >= limit) return;
    if (groups === all) {
      count++;
      if (!first) first = [...placement];
      return;
    }
    let best = -1,
      fewest = size * size + 1;
    // Visit the most constrained unused region. This order is private: the
    // generator consumes first only when there is exactly one solution.
    for (let group = 0; group < size; group++) {
      if (groups & (1 << group)) continue;
      let choices = 0;
      for (const cell of cells[group])
        if (available(cell, rows, columns)) choices++;
      if (!choices) return;
      if (choices < fewest) {
        best = group;
        fewest = choices;
        if (choices === 1) break;
      }
    }
    for (const cell of cells[best]) {
      if (!available(cell, rows, columns)) continue;
      const row = Math.floor(cell / size),
        col = cell % size;
      placement[row] = col;
      search(rows | (1 << row), columns | (1 << col), groups | (1 << best));
      placement[row] = -1;
      if (count >= limit) return;
    }
  };
  if (required) {
    const [row, col] = required;
    placement[row] = col;
    search(1 << row, 1 << col, 1 << regions[row][col]);
  } else search(0, 0, 0);
  return { count, first };
}
