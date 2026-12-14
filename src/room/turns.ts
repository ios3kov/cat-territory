import { halfTurn, lightAt, tileTurn, waveEnd } from './light';
import { field, left, top, surface, textureCache, type Source } from './stage';

type Ctx = CanvasRenderingContext2D;
const unit = 96;
const faceTexture = textureCache(10);
const tileTexture = textureCache(40);
let stitchTexture: HTMLCanvasElement | undefined;

// Bake the bevel, warm stain and edge lighting once per region. The two
// faces share the palette of the actual board, including generated levels.
function facet(color: string, reverse: boolean, n: number) {
  return surface(unit, unit, (g) => {
    g.beginPath();
    g.roundRect(1, 1, 94, 94, 1.36 * n);
    g.fillStyle = color;
    g.fill();
    g.fillStyle = '#ffa4561c';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = '#c88742';
    g.stroke();
    g.clip();
    const grain = g.createLinearGradient(0, 0, 0, unit);
    grain.addColorStop(0, '#54220066');
    grain.addColorStop(0.09, '#5624000b');
    grain.addColorStop(0.66, '#fff9d224');
    grain.addColorStop(0.94, '#ff9c2917');
    grain.addColorStop(1, '#fff7b984');
    g.fillStyle = grain;
    g.fillRect(0, 0, unit, unit);
    for (let y = 10; y < unit; y += 19) {
      g.fillStyle = '#69280709';
      g.fillRect(0, y, unit, 2);
      g.fillStyle = '#fffed510';
      g.fillRect(0, y + 5, unit, 2);
    }
    const bevel = g.createLinearGradient(
      reverse ? unit : 0,
      0,
      reverse ? 0 : unit,
      0,
    );
    bevel.addColorStop(0, '#fff6bbeb');
    bevel.addColorStop(0.065, '#ffe7a140');
    bevel.addColorStop(0.32, 'transparent');
    bevel.addColorStop(0.86, reverse ? '#6a2f0821' : 'transparent');
    bevel.addColorStop(1, reverse ? '#50210675' : '#622c0947');
    g.fillStyle = bevel;
    g.fillRect(0, 0, unit, unit);
  });
}
function stitch(g: Ctx) {
  g.translate(48, 48);
  g.scale(1.72, 1.72);
  g.lineCap = 'round';
  g.globalAlpha = 0.86;
  for (const dir of [-1, 1]) {
    const strand = (y: number, width: number, color: string) => {
      g.beginPath();
      g.moveTo(-6.5 * dir, -6.6 + y);
      g.quadraticCurveTo(0.6 * dir, -0.9 + y, 6.6 * dir, 6.5 + y);
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke();
    };
    strand(0.8, 4.6, '#461f0ec7');
    strand(0, 3.9, '#774127');
    strand(-0.85, 1.15, '#ffc9878a');
  }
}
function portrait(heads: Source, coat: number) {
  const r = heads.width / 940;
  return surface(unit, unit, (g) => {
    g.shadowOffsetY = 3;
    g.shadowBlur = 4;
    g.shadowColor = '#4b1d028f';
    g.drawImage(
      heads,
      [15, 204, 386, 568, 748][coat % 5] * r,
      (coat < 5 ? 35 : 210) * r,
      181 * r,
      174 * r,
      6,
      8,
      84,
      78,
    );
  });
}

// Transfer all tokens together, then scrub without changing cell styles
// or compositing animated DOM shadows behind the canvas.
export function createTurns(grid: HTMLElement, n: number, heads: Source) {
  const step = field / n;
  const colors = new Map<string, HTMLCanvasElement[]>();
  const cross = (stitchTexture ??= surface(unit, unit, stitch));
  const tiles = Array.from(
    grid.querySelectorAll<HTMLElement>('[data-cell-index]'),
    (cell, i) => {
      const col = i % n,
        row = Math.floor(i / n);
      const color = cell.style.getPropertyValue('--hue');
      if (!colors.has(color))
        colors.set(
          color,
          [false, true].map((side) =>
            tileTexture(heads, n + ':' + color + ':' + side, () =>
              facet(color, side, n),
            ),
          ),
        );
      const [front, back] = colors.get(color)!;
      const head = cell.querySelector<HTMLElement>('.live-cat');
      return {
        cell,
        front,
        back,
        face: head
          ? faceTexture(heads, String(head.dataset.coat), () =>
              portrait(heads, Number(head.dataset.coat)),
            )
          : null,
        x: left + step * col,
        y: top + step * row,
        lift: row ? 0.088 : 0.016,
        sign: col % 2 ? 1 : -1,
        at: lightAt((col + 0.5) / n, (row + 0.5) / n),
        marked: false,
      };
    },
  );
  let active = false;
  return {
    sync(progress: number, reduced: boolean) {
      const show = reduced ? progress >= 0.5 : progress > 0;
      if (show === active) return;
      active = show;
      if (show) {
        // The last Auto X marks may have arrived while the player waited.
        for (const t of tiles)
          t.marked = !t.face && !!t.cell.querySelector('.mark-x');
        grid.dataset.rolling = 'true';
      } else delete grid.dataset.rolling;
    },
    paint(g: Ctx, p: number) {
      if (p >= waveEnd) return;
      for (const { at, x, y, front, back, marked, face, sign, lift } of tiles) {
        if (p >= at + halfTurn) continue;
        if (p <= at - halfTurn) {
          if (face || marked) g.drawImage(face ?? cross, x, y, step, step);
          continue;
        }
        const pose = tileTurn(p, at);
        if (typeof pose === 'string') continue;
        const seam = step * pose.seam,
          width = step - seam;
        const rise = pose.lift * lift * step;
        const height = (step + rise * 0.8) / unit;
        const skew = (rise * 0.52) / unit;
        // Both facets meet at the raised ridge. The outside edges pivot
        // in place, without a gap or a change to the board's dimensions.
        if (seam > 0.2) {
          g.save();
          g.transform(
            (seam + 0.45) / unit,
            -skew,
            0,
            height,
            x,
            y - rise * 0.48,
          );
          g.drawImage(back, 0, 0);
          g.restore();
        }
        if (width < 0.2) continue;
        g.save();
        g.transform(width / unit, skew, 0, height, x + seam, y - rise);
        g.drawImage(front, 0, 0);
        if (marked) g.drawImage(cross, 0, 0);
        if (face && pose.headY < 113) {
          g.beginPath();
          g.rect(0, 0, unit, unit);
          g.clip();
          g.translate(unit / 2, unit * (0.5 + 0.0081 * pose.headY));
          g.rotate((pose.headTilt * sign * Math.PI) / 180);
          g.drawImage(face, -unit / 2, -unit / 2);
        }
        g.restore();
      }
    },
    clear() {
      delete grid.dataset.rolling;
    },
  };
}
