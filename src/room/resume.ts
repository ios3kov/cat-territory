// The controller must unmount on suspension, but iOS can still capture the
// outgoing screen. Keep only a non-interactive view of a finished room.
export function captureRoom(holder: HTMLElement | null) {
  if (!holder || holder.firstChild) return;
  const shell = holder.nextElementSibling;
  const canvas = shell?.querySelector<HTMLCanvasElement>(
    '.board-stage:not([data-room-exit]) .room-reveal[data-arrivals="resting"]',
  );
  if (!shell || !canvas || !canvas.width || !canvas.height) return;
  try {
    const copy = shell.cloneNode(true) as HTMLElement;
    copy.querySelector('.board-transition-new-layer')?.remove();
    const surface = copy.querySelector<HTMLCanvasElement>('.room-reveal');
    const context = surface?.getContext('2d');
    if (!context) return;
    // cloneNode does not copy canvas pixels.
    context.drawImage(canvas, 0, 0);
    holder.replaceChildren(copy);
  } catch {
    // Low memory must never prevent saving and releasing the browser lock.
  }
}

export function resumeRoom(holder: HTMLElement | null, active: boolean) {
  if (!holder?.firstChild) return;
  const discard = () => {
    const surface = holder.querySelector<HTMLCanvasElement>('.room-reveal');
    if (surface) surface.width = 0;
    holder.replaceChildren();
  };
  const shell = holder.nextElementSibling;
  const room =
    active &&
    shell?.querySelector<HTMLElement>(
      '.board-wrap[data-restored-room] > .room-reveal',
    );
  const level = (parent: Element) =>
    parent.querySelector('.board')?.getAttribute('aria-label');
  if (
    !shell ||
    !room ||
    room.dataset.arrivals === 'resting' ||
    level(holder) !== level(shell)
  ) {
    discard();
    return;
  }
  // The new controller reads storage independently. Reveal it as soon as
  // the first complete frame is committed, with a bound for missing art.
  const clear = () => {
    observer.disconnect();
    clearTimeout(timeout);
    discard();
  };
  const observer = new MutationObserver(() => {
    if (room.dataset.arrivals === 'resting') clear();
  });
  const timeout = window.setTimeout(clear, 2000);
  observer.observe(room, {
    attributes: true,
    attributeFilter: ['data-arrivals'],
  });
  return () => {
    observer.disconnect();
    clearTimeout(timeout);
  };
}
