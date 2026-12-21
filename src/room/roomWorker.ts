import { createPainter } from './paint';

export type RoomSetup = {
  pixels: number;
  board: readonly number[];
  level: number;
  furniture: ImageBitmap;
  faces: ImageBitmap;
};

let canvas: OffscreenCanvas;
let draw: ReturnType<typeof createPainter>;
self.onmessage = ({ data }: MessageEvent<RoomSetup | number>) => {
  if (typeof data !== 'number') {
    const { pixels, board, level, furniture, faces } = data;
    canvas = new OffscreenCanvas(pixels, pixels);
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    // Each transfer leaves a transparent backing store for the next frame.
    draw = createPainter(ctx, furniture, board, level, faces, true);
    return;
  }
  draw(data);
  const frame = canvas.transferToImageBitmap();
  self.postMessage(frame, { transfer: [frame] });
};
