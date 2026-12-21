import { halfTurn, lightAt, tileTurn, turnStart, waveEnd } from './light';

const turnStyles = [
  '--turn-front',
  '--turn-back',
  '--shade',
  '--glint',
  '--lift',
];

// Move the original marks, never a canvas approximation of the board.
// A cell outside the wave gets no writes until the wave reaches it.
export function createTurns(grid: HTMLElement, n: number) {
  const tiles = Array.from(
    grid.querySelectorAll<HTMLElement>('[data-cell-index]'),
    (cell, i) => {
      const col = i % n,
        row = Math.floor(i / n);
      const cat = !!cell.querySelector('.live-cat');
      const at = lightAt((col + 0.5) / n, (row + 0.5) / n);
      return {
        cell,
        cat,
        sign: col % 2 ? 1 : -1,
        at,
        start: turnStart(at, cat),
        end: at + halfTurn,
        seam: 0,
        state: 'puzzle',
        lastTurn: -1,
        lastGlint: -1,
        lastMotion: '',
      };
    },
  );

  function moveToken(tile: (typeof tiles)[number], motion: string) {
    if (motion === tile.lastMotion) return;
    tile.cell.style.setProperty('--token-turn', motion);
    tile.lastMotion = motion;
  }
  function moveMark(tile: (typeof tiles)[number]) {
    if (!tile.cell.childElementCount) return;
    // Each stitch is 45% wide and folds to the right edge of the tile.
    moveToken(
      tile,
      `translateX(${(50 / 0.45) * tile.seam}%) scaleX(${1 - tile.seam})`,
    );
  }
  function refreshMarks() {
    // Auto X can add a stitch while the player holds the slider still.
    for (const tile of tiles) {
      if (!tile.cat && tile.state === 'moving') moveMark(tile);
    }
  }
  let previous = 0;
  function sync(progress: number, reduced: boolean) {
    const p = reduced ? (progress >= 0.5 ? 1 : 0) : Math.min(progress, waveEnd);
    if (previous === p) return;
    if (!previous) grid.dataset.rolling = 'true';
    if (!p) delete grid.dataset.rolling;
    previous = p;
    for (const tile of tiles) {
      if (tile.state === 'puzzle' && p <= tile.start) continue;
      if (tile.state === 'floor' && p >= tile.end) continue;
      const { cell, at, cat, sign } = tile;
      const pose = tileTurn(p, at, cat);
      const state = typeof pose === 'string' ? pose : 'moving';
      if (tile.state !== state) {
        if (tile.state === 'moving') {
          for (const key of turnStyles) cell.style.removeProperty(key);
          if (tile.lastMotion) cell.style.removeProperty('--token-turn');
        }
        if (state === 'puzzle') delete cell.dataset.turn;
        else cell.dataset.turn = state;
        tile.state = state;
        tile.lastTurn = -1;
        tile.lastGlint = -1;
        tile.lastMotion = '';
      }
      if (typeof pose === 'string') continue;
      // Only the two moving faces project out of the board. Both pivot
      // about the same ridge, measured in the original cell coordinates.
      const style = cell.style;
      // The tile stays flat while its cat ducks. Both faces share a pivot.
      if (tile.lastTurn !== pose.turn) {
        tile.lastTurn = pose.turn;
        const seam = `${pose.seam * 100}%`;
        const angle = `${pose.turn * 90}deg`;
        style.setProperty(
          '--turn-front',
          `translateX(${seam}) perspective(333.333cqw) rotateY(${angle}) scale(${pose.frontScale}, ${pose.height})`,
        );
        style.setProperty(
          '--turn-back',
          `translateX(${pose.seam * 100 - 100}%) perspective(333.333cqw) rotateY(${pose.turn * 90 - 90}deg) scale(${pose.backScale}, ${pose.height})`,
        );
        style.setProperty('--shade', String(pose.shade));
        if (tile.lastGlint !== pose.glint) {
          style.setProperty('--glint', String(pose.glint));
          tile.lastGlint = pose.glint;
        }
        style.setProperty('--lift', String(pose.lift));
      }
      if (cat) {
        moveToken(
          tile,
          `translateY(${pose.headY - 1}%) rotate(${pose.headTilt * sign}deg) scale(${pose.headScale})`,
        );
      } else {
        tile.seam = pose.seam;
        moveMark(tile);
      }
    }
  }
  return { sync, refreshMarks, clear: () => sync(0, false) };
}
