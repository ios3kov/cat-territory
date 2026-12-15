import { duration } from './jumps';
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
  let worker: Worker | undefined;
  let local: ReturnType<typeof createPainter> | undefined;
  let active: Frame | undefined;
  let queued: Frame | undefined;
  let ready = false;
  let timer: number | undefined;
  let displayed = 0;

  function stop() {
    window.clearTimeout(timer);
    worker?.terminate();
    worker = undefined;
    active = queued = undefined;
    local = undefined;
  }

  function publish(frame: Frame) {
    displayed = frame.time;
    if (displayed === duration) stop();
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
    const frame = queued ?? active;
    stop();
    if (frame) drawLocal(frame);
  }

  function send() {
    if (!worker || !active || !ready) return;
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
      try {
        ctx.resetTransform();
        ctx.clearRect(0, 0, pixels, pixels);
        ctx.drawImage(data, 0, 0);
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
    };
    const [furniture, faces] = await Promise.all([
      createImageBitmap(images.furniture),
      createImageBitmap(images.faces),
    ]);
    if (worker !== instance) {
      furniture.close();
      faces.close();
      return;
    }
    const setup: RoomSetup = { pixels, board, level, furniture, faces };
    instance.postMessage(setup, [furniture, faces]);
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
      const frame = { time, present };
      if (!active) begin(frame);
      else if (active.time === time) {
        active = frame;
        queued = undefined;
      } else queued = frame;
    },
    stop,
  };
}
