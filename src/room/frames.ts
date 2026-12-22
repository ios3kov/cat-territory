import { duration, firstPeek } from './jumps';
import type { RoomSetup } from './roomWorker';
import type { createPainter } from './paint';

type Frame = { time: number; present: () => void };
const frameTimeoutMs = 600;
type Artwork = {
  furniture: HTMLImageElement;
  faces: HTMLImageElement;
  renderer: { createPainter: typeof createPainter };
};

// Keep ownership of the display canvas. If the device cannot use a worker,
// we can draw the latest pose locally without replacing the board.
export function roomFrames(
  ctx: CanvasRenderingContext2D,
  images: Artwork,
  board: readonly number[],
  level: number,
  animate: boolean,
) {
  const pixels = ctx.canvas.width;
  const pendingInputs: ImageBitmap[] = [];
  let worker: Worker | undefined;
  let local: ReturnType<typeof createPainter> | undefined;
  let active: Frame | undefined;
  let queued: Frame | undefined;
  let staged: ImageBitmap | undefined;
  let ready = false;
  let timer: number | undefined;
  let displayed = 0;
  let disposed = false;

  function release() {
    window.clearTimeout(timer);
    worker?.terminate();
    worker = undefined;
    for (const bitmap of pendingInputs) bitmap.close();
    pendingInputs.length = 0;
    staged?.close();
    staged = undefined;
    active = queued = undefined;
    local?.dispose();
    local = undefined;
  }

  function publish(frame: Frame) {
    displayed = frame.time;
    if (displayed === duration) release();
    frame.present();
  }

  function drawLocal(frame: Frame) {
    local ??= images.renderer.createPainter(
      ctx,
      images.furniture,
      board,
      level,
      images.faces,
    );
    local(frame.time);
    publish(frame);
  }

  function recover() {
    // A late decode failure or worker event must not reset the local painter.
    if (!worker) return;
    const frame = queued ?? active;
    release();
    if (frame) drawLocal(frame);
  }

  function send() {
    if (!worker || !active || !ready) return;
    // The worker releases its furniture atlas during arrivals. A replay
    // that needs to rewind can still use the original decoded image.
    if (displayed > firstPeek && active.time < displayed) return recover();
    try {
      worker.postMessage(active.time);
    } catch {
      recover();
    }
  }

  function begin(frame: Frame) {
    if (frame.time === displayed) return frame.present();
    if (!worker) return drawLocal(frame);
    active = frame;
    timer = window.setTimeout(recover, frameTimeoutMs);
    send();
  }

  function display(data: ImageBitmap, frame: Frame) {
    try {
      ctx.resetTransform();
      // The bitmap covers the entire field, including the transparent
      // pixels revealed by winding back. Replace it in a single draw.
      ctx.globalCompositeOperation = 'copy';
      try {
        ctx.drawImage(data, 0, 0);
      } finally {
        ctx.globalCompositeOperation = 'source-over';
      }
    } catch {
      recover();
      return;
    } finally {
      data.close();
    }
    active = undefined;
    publish(frame);
    if (queued) {
      const next = queued;
      queued = undefined;
      begin(next);
    }
  }

  async function prepare() {
    const instance = new Worker(new URL('./roomWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker = instance;
    instance.onerror = (e) => {
      e.preventDefault();
      recover();
    };
    instance.onmessageerror = recover;
    instance.onmessage = ({ data }: MessageEvent<ImageBitmap>) => {
      const frame = active;
      if (!frame || worker !== instance) {
        data.close();
        return;
      }
      window.clearTimeout(timer);
      // A quick reversal can return to the visible pose while the worker
      // is painting. Keep that pose instead of flashing an obsolete one.
      if (queued && queued.time === displayed && frame.time <= firstPeek) {
        data.close();
        const latest = queued;
        active = queued = undefined;
        latest.present();
        return;
      }
      // The arrival clock requests a new pose every animation frame.
      // Hold one early result until that tick so two replies cannot paint
      // over each other between refreshes. Never delay the slider, a late
      // frame, or the final pose (which has no following tick).
      if (!queued && frame.time > firstPeek && frame.time < duration) {
        staged = data;
        return;
      }
      display(data, frame);
    };
    // The two decodes can settle independently, even after timeout or resize.
    async function decode(image: HTMLImageElement) {
      const bitmap = await createImageBitmap(image);
      if (worker === instance) pendingInputs.push(bitmap);
      else bitmap.close();
      return bitmap;
    }
    const [furniture, faces] = await Promise.all([
      decode(images.furniture),
      decode(images.faces),
    ]);
    if (worker !== instance) return;
    const setup: RoomSetup = { pixels, board, level, furniture, faces };
    instance.postMessage(setup, [furniture, faces]);
    pendingInputs.length = 0;
    ready = true;
    send();
  }

  if (
    animate &&
    typeof Worker !== 'undefined' &&
    typeof createImageBitmap === 'function' &&
    typeof OffscreenCanvas !== 'undefined' &&
    typeof OffscreenCanvas.prototype.transferToImageBitmap === 'function'
  )
    void prepare().catch(recover);

  return {
    // Never build up a queue of old pointer positions. A repeated request
    // for the same time can reuse the bitmap already on its way.
    draw(time: number, present: () => void) {
      if (disposed) return;
      if (staged && active) {
        const bitmap = staged;
        staged = undefined;
        display(bitmap, active);
      }
      const frame = { time, present };
      if (!active) begin(frame);
      else if (active.time === time) {
        active = frame;
        queued = undefined;
      } else queued = frame;
    },
    stop() {
      disposed = true;
      release();
    },
  };
}
