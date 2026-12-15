import { lightAt, tileTurn, waveEnd } from './light';

const turnStyles = [
  '--token-turn',
  '--seam',
  '--angle',
  '--front-scale',
  '--back-scale',
  '--rise',
  '--shade',
  '--glint',
  '--lift',
  '--duck',
];

// Move the original marks, never a canvas approximation of the board.
// A cell outside the wave gets no writes until the wave reaches it.
export function createTurns(grid: HTMLElement, n: number) {
  const tiles = Array.from(
    grid.querySelectorAll<HTMLElement>('[data-cell-index]'),
    (cell, i) => {
      const col = i % n,
        row = Math.floor(i / n);
      return {
        cell,
        cat: !!cell.querySelector('.live-cat'),
        sign: col % 2 ? 1 : -1,
        at: lightAt((col + 0.5) / n, (row + 0.5) / n),
        state: 'puzzle',
      };
    },
  );

  let previous = 0;
  function sync(progress: number, reduced: boolean) {
    const p = reduced ? (progress >= 0.5 ? 1 : 0) : Math.min(progress, waveEnd);
    if (previous === p) return;
    if (!previous) grid.dataset.rolling = 'true';
    if (!p) delete grid.dataset.rolling;
    previous = p;
    for (const tile of tiles) {
      const { cell, at, cat, sign } = tile;
      const pose = tileTurn(p, at);
      const state = typeof pose === 'string' ? pose : 'moving';
      if (tile.state !== state) {
        if (tile.state === 'moving')
          for (const key of turnStyles) cell.style.removeProperty(key);
        if (state === 'puzzle') delete cell.dataset.turn;
        else cell.dataset.turn = state;
        tile.state = state;
      }
      if (typeof pose === 'string') continue;
      // Only the two moving faces project out of the board. Both pivot
      // about the same ridge, measured in the original cell coordinates.
      const style = cell.style;
      style.setProperty('--seam', `${pose.seam * 100}%`);
      style.setProperty('--angle', `${pose.turn * 90}deg`);
      style.setProperty('--front-scale', String(pose.frontScale));
      style.setProperty('--back-scale', String(pose.backScale));
      style.setProperty('--rise', String(pose.height));
      style.setProperty('--shade', String(pose.shade));
      style.setProperty('--glint', String(pose.glint));
      style.setProperty('--lift', String(pose.lift));
      if (cat) style.setProperty('--duck', `${Math.max(0, pose.headY - 4)}%`);
      // The kitten ducks into its own cell without fading. The stitch
      // folds to the right edge of its tile (each stitch is 45% wide).
      const motion = cat
        ? `translateY(${pose.headY - 1}%) rotate(${pose.headTilt * sign}deg)`
        : `translateX(${(50 / 0.45) * pose.seam}%) scaleX(${1 - pose.seam})`;
      cell.style.setProperty('--token-turn', motion);
    }
  }
  return { sync, clear: () => sync(0, false) };
}
