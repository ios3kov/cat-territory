import type { Piece } from './plan';

// The painted arms and piping take up part of the outside squares. Keep
// the root in the solved square, with the paws on the upholstery.
export function landing(seat: Piece, col: number, row: number) {
  const dx = col + 0.5 - seat.x;
  const dy = row + 0.5 - seat.y;
  const side = -Math.sign(dx);
  if (seat.w === 2) {
    const backed = seat.item !== 'braid' && seat.item !== 'pouf';
    return {
      x: side * (backed ? 0.32 : 0.18),
      y: backed ? -0.19 : -Math.sign(dy) * 0.17,
    };
  }
  if (seat.item === 'sectional' && dy > 0) {
    return { x: dx > 2 ? -0.25 : 0.15, y: dy > 1 ? -0.2 : 0 };
  }
  const edge = Math.abs(dx) > seat.w / 2 - 1;
  const flat = ['sienna', 'chaise', 'ottoman'].includes(seat.item);
  // Two sofas have non-removable pillows painted into their outer seats.
  const pillow = seat.item === 'cognac' || (seat.item === 'paprika' && dx > 0);
  return {
    x: side * (edge ? 0.33 : pillow ? 0.24 : 0),
    y: row === seat.y - seat.h / 2 ? (flat ? 0.22 : 0.44) : -0.17,
  };
}
