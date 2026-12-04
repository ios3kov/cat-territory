export const BEFORE_UPDATE_EVENT = 'cat-territory:before-update';

const PROTOCOL = 2;
const QUIET_WINDOW_MS = 1200;
const PREPARE_TIMEOUT_MS = 5000;
const RESUME_CHECK_THROTTLE_MS = 6 * 60 * 60 * 1000;

type UpdateMessage = {
  type?: string;
  protocol?: number;
  requestId?: string;
  release?: string;
  activated?: boolean;
  retry?: boolean;
};
type Preparation = {
  worker: ServiceWorker;
  port: MessagePort;
  requestId: string;
  receivedAt: number;
};

function startServiceWorkerUpdates() {
  const documentRelease = document
    .querySelector('meta[name="cat-territory-release"]')
    ?.getAttribute('content');
  if (!documentRelease) return;
  let registration: ServiceWorkerRegistration | null = null;
  let waitingWorker: ServiceWorker | null = null;
  let preparation: Preparation | null = null;
  let activationTimer: number | null = null;
  let activationRequested = false;
  let interactionVersion = 0;
  const activePointers = new Set<number>();
  let composing = false;
  let lastInteractionAt = performance.now();
  let lastUpdateCheckAt = 0;
  let reloadPending = false;
  let reloading = false;

  const flushSession = () =>
    window.dispatchEvent(new Event(BEFORE_UPDATE_EVENT, { cancelable: true }));
  const hasInput = () =>
    activePointers.size > 0 ||
    composing ||
    Boolean(
      document.activeElement?.matches(
        'textarea, input:not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]), [contenteditable="true"]',
      ),
    );
  const clearTimer = () => {
    if (activationTimer !== null) window.clearTimeout(activationTimer);
    activationTimer = null;
  };

  const requestActivation = () => {
    const worker = waitingWorker;
    if (!worker || worker.state !== 'installed' || activationRequested) return;
    activationRequested = true;
    const startedAt = interactionVersion;
    const channel = new MessageChannel();
    const finish = (retry = false) => {
      clearTimeout(timeout);
      channel.port1.close();
      activationRequested = false;
      // An input that ended while the coordinator was finishing needs a fresh
      // attempt. An unknown/legacy client does not cause endless polling.
      if (retry || interactionVersion !== startedAt) scheduleWork();
    };
    const timeout = window.setTimeout(finish, PREPARE_TIMEOUT_MS * 3);
    channel.port1.onmessage = ({ data }: MessageEvent<UpdateMessage>) => {
      if (data?.protocol === PROTOCOL && data.type === 'UPDATE_RESULT')
        finish(data.retry);
    };
    try {
      worker.postMessage({ type: 'ACTIVATE_UPDATE', protocol: PROTOCOL }, [
        channel.port2,
      ]);
    } catch {
      finish();
    }
  };

  const work = () => {
    activationTimer = null;
    if (reloading || hasInput()) return;
    const quietFor = performance.now() - lastInteractionAt;
    if (quietFor < QUIET_WINDOW_MS) {
      scheduleWork();
      return;
    }
    if (reloadPending) {
      if (document.visibilityState === 'hidden' || !flushSession()) return;
      reloading = true;
      window.location.reload();
      return;
    }
    if (preparation) {
      const pending = preparation;
      preparation = null;
      const saved = flushSession();
      pending.port.postMessage({
        type: saved ? 'UPDATE_READY' : 'UPDATE_BUSY',
        protocol: PROTOCOL,
        requestId: pending.requestId,
        release: documentRelease,
      });
      pending.port.close();
      if (!saved) return;
      // A held gesture may outlive the worker's bounded attempt. Restart the
      // agreement instead of treating its stale READY as authorization.
      if (performance.now() - pending.receivedAt >= PREPARE_TIMEOUT_MS)
        requestActivation();
      return;
    }
    requestActivation();
  };

  function scheduleWork() {
    clearTimer();
    if (
      reloading ||
      hasInput() ||
      (!reloadPending && !preparation && !waitingWorker)
    )
      return;
    activationTimer = window.setTimeout(
      work,
      Math.max(0, QUIET_WINDOW_MS - (performance.now() - lastInteractionAt)),
    );
  }

  const noteInteraction = () => {
    lastInteractionAt = performance.now();
    interactionVersion += 1;
    scheduleWork();
  };
  const syncController = () => {
    const controller = navigator.serviceWorker.controller;
    if (!controller) return;
    controller.postMessage({
      type: 'CLIENT_RELEASE',
      protocol: PROTOCOL,
      release: documentRelease,
    });
    const channel = new MessageChannel();
    const requestId = crypto.randomUUID();
    const timeout = window.setTimeout(() => channel.port1.close(), 2000);
    channel.port1.onmessage = ({ data }: MessageEvent<UpdateMessage>) => {
      if (
        data?.protocol !== PROTOCOL ||
        data.type !== 'RELEASE_INFO' ||
        data.requestId !== requestId
      )
        return;
      clearTimeout(timeout);
      channel.port1.close();
      if (
        navigator.serviceWorker.controller === controller &&
        data.release !== documentRelease
      ) {
        reloadPending = true;
        scheduleWork();
      }
    };
    controller.postMessage(
      { type: 'GET_RELEASE_INFO', protocol: PROTOCOL, requestId },
      [channel.port2],
    );
  };
  const queueWorker = (worker: ServiceWorker | null) => {
    if (!worker || !navigator.serviceWorker.controller) return;
    waitingWorker = worker;
    scheduleWork();
  };

  window.addEventListener(
    'pointerdown',
    (event) => {
      activePointers.add(event.pointerId);
      noteInteraction();
    },
    true,
  );
  for (const type of ['pointerup', 'pointercancel'] as const)
    window.addEventListener(
      type,
      (event) => {
        activePointers.delete(event.pointerId);
        noteInteraction();
      },
      true,
    );
  window.addEventListener('keydown', noteInteraction, true);
  window.addEventListener('input', noteInteraction, true);
  window.addEventListener('focusout', noteInteraction, true);
  window.addEventListener(
    'compositionstart',
    () => {
      composing = true;
      noteInteraction();
    },
    true,
  );
  window.addEventListener(
    'compositionend',
    () => {
      composing = false;
      noteInteraction();
    },
    true,
  );
  window.addEventListener(
    'blur',
    (event) => {
      // Captured element blur is common while a board gesture moves focus.
      // Only loss of the window itself ends the pointer interaction here.
      if (event.target !== window) return;
      activePointers.clear();
      composing = false;
      noteInteraction();
    },
    true,
  );
  navigator.serviceWorker.addEventListener('controllerchange', syncController);
  navigator.serviceWorker.addEventListener('message', (event) => {
    const message = event.data as UpdateMessage | null;
    const port = event.ports[0];
    if (!port || message?.protocol !== PROTOCOL || !message.requestId) return;
    if (
      message.type === 'GET_DOCUMENT_RELEASE' &&
      event.source === navigator.serviceWorker.controller
    ) {
      port.postMessage({
        type: 'DOCUMENT_RELEASE',
        protocol: PROTOCOL,
        requestId: message.requestId,
        release: documentRelease,
      });
      port.close();
    } else if (
      message.type === 'PREPARE_UPDATE' &&
      event.source === registration?.waiting
    ) {
      preparation?.port.close();
      const worker = event.source as ServiceWorker;
      waitingWorker = worker;
      preparation = {
        worker,
        port,
        requestId: message.requestId,
        receivedAt: performance.now(),
      };
      scheduleWork();
    }
  });

  void navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((registered) => {
      registration = registered;
      const checkForUpdate = () => {
        lastUpdateCheckAt = Date.now();
        void registered.update().catch(() => undefined);
      };
      const watchInstallingWorker = () => {
        const worker = registered.installing;
        if (!worker) return;
        const installed = () => {
          if (worker.state === 'installed') queueWorker(registered.waiting);
        };
        worker.addEventListener('statechange', installed);
        installed();
      };
      registered.addEventListener('updatefound', watchInstallingWorker);
      watchInstallingWorker();
      queueWorker(registered.waiting);
      syncController();
      checkForUpdate();
      const resume = () => {
        interactionVersion += 1;
        if (document.visibilityState !== 'hidden') {
          syncController();
          if (Date.now() - lastUpdateCheckAt >= RESUME_CHECK_THROTTLE_MS)
            checkForUpdate();
        }
        queueWorker(registered.waiting);
        scheduleWork();
      };
      document.addEventListener('visibilitychange', resume);
      document.addEventListener('resume', resume);
      window.addEventListener('pageshow', resume);
      window.addEventListener('focus', resume);
    })
    .catch(() => undefined);
}

export function installServiceWorkerUpdates() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  if (document.readyState === 'complete') startServiceWorkerUpdates();
  else
    window.addEventListener('load', startServiceWorkerUpdates, { once: true });
}
