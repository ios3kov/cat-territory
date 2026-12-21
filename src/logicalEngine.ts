export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export type BoardCell = 0 | 1 | 2;
export type HintTechnique =
  'single' | 'intersection' | 'contradiction' | 'repair';
export type LogicalHint = {
  kind: 'place' | 'eliminate' | 'repair';
  cell: number;
  highlight: number[];
  focus?: number[];
  eliminate?: number[];
  prompt: string;
  reason: string;
  technique: HintTechnique;
};
export type LogicalAnalysis = {
  solved: boolean;
  difficulty: Difficulty;
  score: number;
  singles: number;
  intersections: number;
  contradictions: number;
};
type State = { cats: Set<number>; candidates: Set<number> };
function context(regions: number[][]) {
  const size = regions.length,
    count = size * size,
    row = (c: number) => Math.floor(c / size),
    col = (c: number) => c % size,
    region = (c: number) => regions[row(c)][col(c)],
    rowCells = Array.from({ length: size }, (_, r) =>
      Array.from({ length: size }, (_, c) => r * size + c),
    ),
    colCells = Array.from({ length: size }, (_, c) =>
      Array.from({ length: size }, (_, r) => r * size + c),
    ),
    regionCells = new Map<number, number[]>(),
    rows = (r: number) => rowCells[r],
    cols = (c: number) => colCells[c],
    regs = (g: number) => regionCells.get(g) ?? [],
    conflict = (a: number, b: number) =>
      row(a) === row(b) ||
      col(a) === col(b) ||
      region(a) === region(b) ||
      (Math.abs(row(a) - row(b)) <= 1 && Math.abs(col(a) - col(b)) <= 1);
  // Keep cell order and cache only within this analysis. The generator mutates
  // region matrices between calls; hints only read these per-call arrays.
  for (let cell = 0; cell < count; cell++) {
    const group = region(cell);
    // The previous strict-equality filter never matched NaN region labels.
    if (Number.isNaN(group)) continue;
    const cells = regionCells.get(group);
    if (cells) cells.push(cell);
    else regionCells.set(group, [cell]);
  }
  return { size, count, row, col, region, rows, cols, regs, conflict };
}
type C = ReturnType<typeof context>;
function state(
  c: C,
  board?: BoardCell[],
  trustPlayerMarks = true,
): State | null {
  const cats = new Set<number>(),
    candidates = new Set<number>();
  for (let cell = 0; cell < c.count; cell++) {
    if (board?.[cell] === 2) cats.add(cell);
    if (!trustPlayerMarks || board?.[cell] !== 1) candidates.add(cell);
  }
  const placed = [...cats];
  for (let a = 0; a < placed.length; a++)
    for (let b = a + 1; b < placed.length; b++)
      if (c.conflict(placed[a], placed[b])) return null;
  for (const cat of cats) {
    for (const candidate of [...candidates])
      if (candidate !== cat && c.conflict(cat, candidate))
        candidates.delete(candidate);
    candidates.add(cat);
  }
  return { cats, candidates };
}
const hasCat = (cells: number[], cats: Set<number>) =>
  cells.some((c) => cats.has(c));
const candidates = (cells: number[], set: Set<number>) =>
  cells.filter((c) => set.has(c));
function single(c: C, s: State): LogicalHint | null {
  for (let r = 0; r < c.size; r++) {
    const cells = c.rows(r);
    if (hasCat(cells, s.cats)) continue;
    const x = candidates(cells, s.candidates);
    if (x.length === 1)
      return {
        kind: 'place',
        cell: x[0],
        highlight: cells,
        focus: cells,
        prompt: `Only one spot works in row ${r + 1}.`,
        reason: `Only column ${c.col(x[0]) + 1} fits in row ${r + 1}.`,
        technique: 'single',
      };
  }
  for (let k = 0; k < c.size; k++) {
    const cells = c.cols(k);
    if (hasCat(cells, s.cats)) continue;
    const x = candidates(cells, s.candidates);
    if (x.length === 1)
      return {
        kind: 'place',
        cell: x[0],
        highlight: cells,
        focus: cells,
        prompt: `Only one spot works in column ${k + 1}.`,
        reason: `Only row ${c.row(x[0]) + 1} fits in column ${k + 1}.`,
        technique: 'single',
      };
  }
  for (let g = 0; g < c.size; g++) {
    const cells = c.regs(g);
    if (hasCat(cells, s.cats)) continue;
    const x = candidates(cells, s.candidates);
    if (x.length === 1)
      return {
        kind: 'place',
        cell: x[0],
        highlight: cells,
        focus: cells,
        prompt: 'Only one spot works in this area.',
        reason: `Only row ${c.row(x[0]) + 1}, column ${c.col(x[0]) + 1} fits in this area.`,
        technique: 'single',
      };
  }
  return null;
}
function intersection(c: C, s: State): LogicalHint | null {
  for (let g = 0; g < c.size; g++) {
    const source = candidates(c.regs(g), s.candidates).filter(
      (x) => !s.cats.has(x),
    );
    if (source.length < 2) continue;
    const rows = new Set(source.map(c.row));
    if (rows.size === 1) {
      const r = c.row(source[0]),
        targets = candidates(c.rows(r), s.candidates).filter(
          (x) => c.region(x) !== g && !s.cats.has(x),
        );
      if (targets.length)
        return {
          kind: 'eliminate',
          cell: targets[0],
          highlight: [...source, ...targets],
          focus: source,
          eliminate: targets,
          prompt: `This area needs its cat in row ${r + 1}.`,
          reason: `Row ${r + 1} needs its cat here. Rule out other colors in this row.`,
          technique: 'intersection',
        };
    }
    const cols = new Set(source.map(c.col));
    if (cols.size === 1) {
      const k = c.col(source[0]),
        targets = candidates(c.cols(k), s.candidates).filter(
          (x) => c.region(x) !== g && !s.cats.has(x),
        );
      if (targets.length)
        return {
          kind: 'eliminate',
          cell: targets[0],
          highlight: [...source, ...targets],
          focus: source,
          eliminate: targets,
          prompt: `This area needs its cat in column ${k + 1}.`,
          reason: `Column ${k + 1} needs its cat here. Rule out other colors in this column.`,
          technique: 'intersection',
        };
    }
  }
  for (let r = 0; r < c.size; r++) {
    const source = candidates(c.rows(r), s.candidates).filter(
      (x) => !s.cats.has(x),
    );
    if (source.length < 2) continue;
    const gs = new Set(source.map(c.region));
    if (gs.size === 1) {
      const g = c.region(source[0]),
        targets = candidates(c.regs(g), s.candidates).filter(
          (x) => c.row(x) !== r && !s.cats.has(x),
        );
      if (targets.length)
        return {
          kind: 'eliminate',
          cell: targets[0],
          highlight: [...source, ...targets],
          focus: source,
          eliminate: targets,
          prompt: `Row ${r + 1} needs a cat in this area.`,
          reason: `This color needs row ${r + 1}. Rule out its other rows.`,
          technique: 'intersection',
        };
    }
  }
  for (let k = 0; k < c.size; k++) {
    const source = candidates(c.cols(k), s.candidates).filter(
      (x) => !s.cats.has(x),
    );
    if (source.length < 2) continue;
    const gs = new Set(source.map(c.region));
    if (gs.size === 1) {
      const g = c.region(source[0]),
        targets = candidates(c.regs(g), s.candidates).filter(
          (x) => c.col(x) !== k && !s.cats.has(x),
        );
      if (targets.length)
        return {
          kind: 'eliminate',
          cell: targets[0],
          highlight: [...source, ...targets],
          focus: source,
          eliminate: targets,
          prompt: `Column ${k + 1} needs a cat in this area.`,
          reason: `This color needs column ${k + 1}. Rule out its other columns.`,
          technique: 'intersection',
        };
    }
  }
  return null;
}
function solvable(c: C, s: State, assumed?: number) {
  const required = new Set(s.cats);
  if (assumed !== undefined) required.add(assumed);
  const req = [...required];
  for (let a = 0; a < req.length; a++)
    for (let b = a + 1; b < req.length; b++)
      if (c.conflict(req[a], req[b])) return false;
  const usedC = new Set<number>(),
    usedR = new Set<number>(),
    chosen: number[] = [];
  const search = (r: number): boolean => {
    if (r === c.size) return true;
    const forced = req.find((x) => c.row(x) === r),
      choices =
        forced !== undefined
          ? [forced]
          : c.rows(r).filter((x) => s.candidates.has(x));
    for (const cell of choices) {
      const col = c.col(cell),
        reg = c.region(cell);
      if (
        usedC.has(col) ||
        usedR.has(reg) ||
        (r > 0 && Math.abs(col - c.col(chosen[r - 1])) <= 1)
      )
        continue;
      chosen[r] = cell;
      usedC.add(col);
      usedR.add(reg);
      if (search(r + 1)) return true;
      usedC.delete(col);
      usedR.delete(reg);
    }
    return false;
  };
  return search(0);
}
function contradiction(
  c: C,
  s: State,
  unique: readonly number[] | null = null,
): LogicalHint | null {
  for (const cell of s.candidates)
    if (
      !s.cats.has(cell) &&
      (unique ? unique[c.row(cell)] !== c.col(cell) : !solvable(c, s, cell))
    )
      return {
        kind: 'eliminate',
        cell,
        highlight: [cell],
        focus: [cell],
        eliminate: [cell],
        prompt: 'Could a cat go in this spot?',
        reason: 'A cat here makes the puzzle impossible.',
        technique: 'contradiction',
      };
  return null;
}
function apply(c: C, s: State, h: LogicalHint) {
  if (h.kind === 'place') {
    s.cats.add(h.cell);
    for (const x of [...s.candidates])
      if (x !== h.cell && c.conflict(h.cell, x)) s.candidates.delete(x);
    s.candidates.add(h.cell);
  } else if (h.kind === 'eliminate')
    for (const x of h.eliminate ?? [h.cell]) s.candidates.delete(x);
}
// Prefer an exclusion the player can verify by eye to a search proof.
// Keep hint ordering separate from difficulty scoring and level generation.
function blockedGroup(c: C, s: State): LogicalHint | null {
  for (let i = 0; i < c.size; i++) {
    const groups = [
      [c.rows(i), 'row ' + (i + 1)],
      [c.cols(i), 'column ' + (i + 1)],
      [c.regs(i), 'this area'],
    ] as const;
    for (const [cells, name] of groups) {
      if (hasCat(cells, s.cats)) continue;
      const focus = candidates(cells, s.candidates);
      if (focus.length < 2) continue;
      const eliminate = [...s.candidates].filter(
        (target) =>
          !s.cats.has(target) &&
          !focus.includes(target) &&
          focus.every((source) => c.conflict(source, target)),
      );
      if (eliminate.length)
        return {
          kind: 'eliminate',
          cell: eliminate[0],
          focus,
          eliminate,
          highlight: [...focus, ...eliminate],
          prompt: 'Which spot would block ' + name + '?',
          reason:
            eliminate.length === 1
              ? 'A cat here blocks every spot in ' + name + '.'
              : 'Each marked spot would block ' + name + '.',
          technique: 'intersection',
        };
    }
  }
  return null;
}
function userHint(c: C, board: BoardCell[]): LogicalHint | null {
  const visible = state(c, board, false);
  if (!visible) return null;
  for (let step = 0; step < c.count * 20; step++) {
    const next =
      single(c, visible) ??
      intersection(c, visible) ??
      blockedGroup(c, visible) ??
      contradiction(c, visible);
    if (!next) return null;
    if (next.kind === 'place') {
      if (board[next.cell] === 1)
        return {
          kind: 'repair',
          cell: next.cell,
          highlight: [next.cell],
          focus: next.focus,
          prompt: 'This X conflicts with a forced cat.',
          reason: `${next.reason} Remove the X here before continuing.`,
          technique: 'repair',
        };
      if (board[next.cell] !== 2) return next;
      apply(c, visible, next);
      continue;
    }
    const targets = (next.eliminate ?? [next.cell]).filter(
      (cell) => !visible.cats.has(cell),
    );
    const remaining = targets.filter((cell) => board[cell] !== 1);
    if (remaining.length)
      return {
        ...next,
        focus: next.focus?.filter((id) => board[id] !== 1),
        cell: remaining[0],
        eliminate: remaining,
        highlight: [
          ...(next.focus ?? []).filter((id) => board[id] !== 1),
          ...remaining,
        ],
      };
    apply(c, visible, next);
  }
  return null;
}
function boardSolvable(c: C, b: BoardCell[]) {
  const s = state(c, b);
  return Boolean(s && solvable(c, s));
}
function repair(c: C, b: BoardCell[]): LogicalHint | null {
  const moves = Array.from({ length: c.count }, (_, x) => x).filter(
      (x) => b[x] !== 0,
    ),
    bad = moves.find((x) => {
      const one = Array(c.count).fill(0) as BoardCell[];
      one[x] = b[x];
      return !boardSolvable(c, one);
    });
  if (bad !== undefined) {
    const crossed = b[bad] === 1;
    return {
      kind: 'repair',
      cell: bad,
      highlight: [bad],
      focus: c.rows(c.row(bad)),
      prompt: crossed
        ? 'An X in this row hides a cat.'
        : 'Check the cat in this row.',
      reason: crossed
        ? 'A cat needs this spot. Clear the X.'
        : 'No solution uses a cat here. Remove it.',
      technique: 'repair',
    };
  }
  for (const cell of moves) {
    const without = [...b] as BoardCell[];
    without[cell] = 0;
    if (boardSolvable(c, without))
      return {
        kind: 'repair',
        cell,
        highlight: [cell],
        focus: [cell],
        prompt: 'These marks cannot all be right.',
        reason: 'Clear this spot to reopen a solution.',
        technique: 'repair',
      };
  }
  return null;
}
export function getLogicalHint(regions: number[][], board: BoardCell[]) {
  const c = context(regions),
    asserted = state(c, board);
  if (!asserted || !solvable(c, asserted)) return repair(c, board);
  return userHint(c, board);
}
export function analyzeLogicalPuzzle(
  regions: number[][],
  unique: readonly number[] | null = null,
): LogicalAnalysis {
  const c = context(regions),
    s = state(c)!;
  let singles = 0,
    intersections = 0,
    contradictions = 0;
  for (let step = 0; step < c.count * 20 && s.cats.size < c.size; step++) {
    const a = single(c, s);
    if (a) {
      singles++;
      apply(c, s, a);
      continue;
    }
    const b = intersection(c, s);
    if (b) {
      intersections++;
      apply(c, s, b);
      continue;
    }
    // A candidate outside the only solution is impossible. Reuse that proof
    // while the solution remains available, preserving the order and score.
    const d = contradiction(
      c,
      s,
      unique?.every((col, row) => s.candidates.has(row * c.size + col))
        ? unique
        : null,
    );
    if (d) {
      contradictions++;
      apply(c, s, d);
      continue;
    }
    break;
  }
  const solved = s.cats.size === c.size,
    score = singles + intersections * 10 + contradictions * 100,
    difficulty: Difficulty =
      contradictions === 0 && intersections <= 2
        ? 'Easy'
        : contradictions <= 2
          ? 'Medium'
          : 'Hard';
  return { solved, difficulty, score, singles, intersections, contradictions };
}
