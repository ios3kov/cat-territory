import { createPainter } from './paint';
import { firstPeek } from './jumps';

export type RoomSetup = {
  pixels: number;
  board: readonly number[];
  level: number;
  furniture: ImageBitmap;
  faces: ImageBitmap;
};

let canvas: OffscreenCanvas;
let draw: ReturnType<typeof createPainter>;
let atlas: ImageBitmap | undefined;
self.onmessage = ({ data }: MessageEvent<RoomSetup | number>) => {
  if (typeof data !== 'number') {
    const { pixels, board, level, furniture, faces } = data;
    canvas = new OffscreenCanvas(pixels, pixels);
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    // Each transfer leaves a transparent backing store for the next frame.
    draw = createPainter(ctx, furniture, board, level, faces, true);
    atlas = furniture;
    return;
  }
  draw(data);
  // Only the confirmed jump clock can pass firstPeek. The backdrop now
  // owns the furniture pixels. The faces stay available for arrivals.
  if (atlas && data > firstPeek) {
    atlas.close();
    atlas = undefined;
  }
  const frame = canvas.transferToImageBitmap();
  self.postMessage(frame, { transfer: [frame] });
};
