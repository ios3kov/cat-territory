import { expect, test } from '@playwright/test';
import { getLogicalHint, type BoardCell } from '../src/logicalEngine';
import { levelData } from './helpers/generatedLevel';

// Enumerate by columns independently from the game's row-first solver.
// An X is safe only if no completion can put a cat there.
function enumerate(regions: number[][]) {
  const n = regions.length,
    positions = Array<number>(n).fill(-2);
  const answers: number[][] = [];
  function visit(col: number, rows: number, groups: number) {
    if (col === n) {
      answers.push(positions.map((r, c) => r * n + c));
      return;
    }
    for (let row = 0; row < n; row++) {
      const r = 1 << row,
        g = 1 << regions[row][col];
      if (
        rows & r ||
        groups & g ||
        (col && Math.abs(positions[col - 1] - row) < 2)
      )
        continue;
      positions[col] = row;
      visit(col + 1, rows | r, groups | g);
    }
  }
  visit(0, 0, 0);
  return answers;
}
test('hints agree with independent solutions during play and when fixing marks', async ({}, info) => {
  test.skip(info.project.name !== 'chromium', 'Pure solver test');
  test.setTimeout(120000);
  const counts = { place: 0, eliminate: 0, repair: 0 };
  for (let index = 0; index < 40; index++) {
    const { level, solutionCells } = levelData(index);
    const answers = enumerate(level.regions);
    expect(answers.length).toBe(1);
    const answer = new Set(answers[0]);
    expect(answer).toEqual(new Set(solutionCells));
    const blank = (): BoardCell[] => Array(level.size ** 2).fill(0);
    function check(board: BoardCell[], error = false) {
      const original = board.slice();
      const h = getLogicalHint(level.regions, board);
      if (!h || board.some((c, i) => original[i] !== c))
        throw Error('Invalid hint on level ' + (index + 1));
      const good = (id: number) =>
        Number.isInteger(id) && id >= 0 && id < board.length;
      const targets =
        h.kind === 'eliminate' ? (h.eliminate ?? [h.cell]) : [h.cell];
      if (
        !good(h.cell) ||
        !h.focus?.length ||
        !h.highlight.includes(h.cell) ||
        !h.reason ||
        !h.prompt ||
        ![...h.focus, ...h.highlight, ...targets].every(good)
      )
        throw Error('Invalid clue ' + JSON.stringify(h));
      if ((h.kind === 'repair') !== error)
        throw Error('Wrong hint type on level ' + (index + 1));
      for (const id of targets) {
        if (h.kind === 'repair') {
          if (!board[id] || answer.has(id) === (board[id] === 2))
            throw Error('Unwarranted correction');
          board[id] = 0;
        } else {
          if (board[id] !== 0 || answer.has(id) !== (h.kind === 'place'))
            throw Error('Unsafe advice ' + JSON.stringify(h));
          board[id] = h.kind === 'place' ? 2 : 1;
        }
      }
      counts[h.kind]++;
    }
    const board = blank();
    for (
      let step = 0;
      step < board.length && board.filter((x) => x === 2).length < level.size;
      step++
    )
      check(board);
    expect(board.flatMap((v, i) => (v === 2 ? [i] : []))).toEqual(
      solutionCells,
    );
    expect(getLogicalHint(level.regions, board)).toBeNull();
    for (let j = 0; j < level.size; j++) {
      const mixed = blank();
      for (let c = 0; c < mixed.length; c++) {
        if (answer.has(c) && (c + j) % 3 === 0 && c !== solutionCells[j])
          mixed[c] = 2;
        if (!answer.has(c) && (c * 7 + j) % 11 < 3) mixed[c] = 1;
      }
      check(mixed.slice());
      mixed[solutionCells[j]] = 1;
      check(mixed, true);
      check(mixed);
    }
    const wrong = blank();
    wrong[solutionCells[0]] = 1;
    wrong[solutionCells.at(-1)!] = 1;
    check(wrong, true);
    check(wrong, true);
    wrong[solutionCells[0] === 0 ? 1 : 0] = 2;
    check(wrong, true);
  }
  console.log('Independent hint checks', counts);
});
