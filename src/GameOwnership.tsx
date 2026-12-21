import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { captureRoom, resumeRoom } from './room/resume';
import { flushSync } from 'react-dom';
import { LoadingTerritory } from './LoadingTerritory';
import { storageSet } from './storage';
import { BEFORE_GAME_RELEASE_EVENT, setGameOwnership } from './gameOwnership';

const LOCK = 'cat-territory-active-game-v1';
const SIGNAL = 'cat-territory-tab-transfer-v1';
type State = 'checking' | 'active' | 'suspended' | 'waiting' | 'unavailable';
type Signal = {
  type: 'request' | 'released' | 'acquired';
  target: string;
  nonce: string;
};
const messageId = () =>
  crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

// Keep every game mutation under one browser-managed lock, including React
// cleanup saves. Storage messages only request a transfer; they grant no lease.
export function GameOwnership({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('checking');
  const preview = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (state !== 'suspended')
      return resumeRoom(preview.current, state === 'active');
  }, [state]);
  const action = useRef<() => void>(() => undefined);
  useEffect(() => {
    let cancelled = false;
    let suspended = document.visibilityState === 'hidden';
    type Intent = { nonce: string; seenOwners: Set<string> };
    type Attempt = {
      controller: AbortController;
      generation: number;
      intent?: Intent;
      activated: boolean;
    };
    let generation = 0;
    let intent: Intent | undefined;
    let attempt: Attempt | undefined;
    let retry: number | undefined;
    let release: (() => void) | undefined;
    let lease: Promise<unknown> | undefined;
    let channel: BroadcastChannel | undefined;
    const id = messageId();
    try {
      channel = new BroadcastChannel(SIGNAL);
    } catch {
      // Storage events can deliver transfers when BroadcastChannel is blocked.
    }
    const send = (type: Signal['type'], target: string, nonce: string) => {
      const message: Signal = { type, target, nonce };
      channel?.postMessage(message);
      storageSet(SIGNAL, JSON.stringify(message));
    };
    const cancelPending = () => {
      generation++;
      clearTimeout(retry);
      intent = undefined;
      const pending = attempt;
      attempt = undefined;
      pending?.controller.abort();
    };
    const claim = (explicit?: Intent) => {
      if (cancelled || suspended || release || attempt) return;
      if (!navigator.locks) {
        intent = undefined;
        setState('unavailable');
        return;
      }
      const current: Attempt = {
        controller: new AbortController(),
        generation,
        intent: explicit,
        activated: false,
      };
      attempt = current;
      const failed = () => {
        if (attempt !== current || current.activated) return;
        attempt = undefined;
        if (intent === current.intent) intent = undefined;
        clearTimeout(retry);
        if (!cancelled && !current.controller.signal.aborted)
          setState('unavailable');
      };
      try {
        lease = navigator.locks
          .request(
            LOCK,
            explicit
              ? { signal: current.controller.signal }
              : { ifAvailable: true },
            async (lock) => {
              if (
                attempt !== current ||
                current.generation !== generation ||
                current.controller.signal.aborted ||
                cancelled ||
                suspended ||
                document.visibilityState === 'hidden' ||
                (explicit && intent !== explicit)
              )
                return;
              if (!lock) {
                setState('waiting');
                return;
              }
              current.activated = true;
              attempt = undefined;
              intent = undefined;
              clearTimeout(retry);
              await new Promise<void>((unlock) => {
                release = unlock;
                setGameOwnership(true);
                setState('active');
                // A requester may have signalled before this queued grant.
                // Announce the new lease so still-waiting intents can ask it.
                send('acquired', id, messageId());
              });
            },
          )
          .then(() => {
            // A released lease must not finalize a newer attempt.
            if (!current.activated && attempt === current) attempt = undefined;
          })
          .catch(failed);
      } catch {
        failed();
      }
    };
    const yieldGame = async (request?: Signal) => {
      if (!release) return;
      const unlock = release,
        held = lease;
      release = undefined;
      window.dispatchEvent(new Event(BEFORE_GAME_RELEASE_EVENT));
      setGameOwnership(false);
      // Unmount synchronously: the old controller and persistence effects must
      // finish before another tab can read or write the shared game.
      if (!request) captureRoom(preview.current);
      flushSync(() => setState(request ? 'waiting' : 'suspended'));
      unlock();
      await held;
      if (!cancelled && request)
        send('released', request.target, request.nonce);
    };
    const receive = (data: unknown) => {
      if (cancelled || !data || typeof data !== 'object') return;
      const message = data as Partial<Signal>;
      if (
        typeof message.target !== 'string' ||
        typeof message.nonce !== 'string'
      )
        return;
      if (message.type === 'request' && message.target !== id)
        void yieldGame(message as Signal);
      else if (
        message.type === 'acquired' &&
        message.target !== id &&
        intent &&
        attempt?.intent === intent &&
        !suspended &&
        document.visibilityState !== 'hidden'
      ) {
        const owner = JSON.stringify([message.target, message.nonce]);
        if (intent.seenOwners.has(owner)) return;
        intent.seenOwners.add(owner);
        send('request', id, intent.nonce);
      }
    };
    const storage = (event: StorageEvent) => {
      if (event.key !== SIGNAL || !event.newValue) return;
      try {
        receive(JSON.parse(event.newValue));
      } catch {
        /* Ignore invalid signals. */
      }
    };
    const hide = () => {
      suspended = true;
      cancelPending();
      void yieldGame();
    };
    const show = () => {
      suspended = document.visibilityState === 'hidden';
      void claim();
    };
    const visibility = () =>
      document.visibilityState === 'hidden' ? hide() : show();
    if (channel) channel.onmessage = (event) => receive(event.data);
    window.addEventListener('storage', storage);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    document.addEventListener('freeze', hide);
    document.addEventListener('resume', show);
    document.addEventListener('visibilitychange', visibility);
    action.current = () => {
      suspended = document.visibilityState === 'hidden';
      cancelPending();
      if (cancelled || suspended || release) return;
      const next: Intent = { nonce: messageId(), seenOwners: new Set() };
      intent = next;
      claim(next);
      if (intent !== next) return;
      send('request', id, next.nonce);
      // One fallback can recover a delayed signal; acquisition itself waits
      // in the native queue and never polls availability.
      retry = window.setTimeout(() => {
        if (
          !cancelled &&
          !suspended &&
          document.visibilityState !== 'hidden' &&
          intent === next
        )
          send('request', id, next.nonce);
      }, 150);
    };
    // StrictMode immediately tears down its first effect. Do not enqueue that
    // cancelled effect's request ahead of the live owner's request.
    queueMicrotask(() => {
      void claim();
    });
    return () => {
      cancelled = true;
      cancelPending();
      action.current = () => undefined;
      window.removeEventListener('storage', storage);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      document.removeEventListener('freeze', hide);
      document.removeEventListener('resume', show);
      document.removeEventListener('visibilitychange', visibility);
      channel?.close();
      // Child passive cleanups run during this unmount. Resolve afterwards.
      const unlock = release;
      release = undefined;
      if (unlock) {
        window.dispatchEvent(new Event(BEFORE_GAME_RELEASE_EVENT));
        setGameOwnership(false);
      }
      queueMicrotask(() => unlock?.());
    };
  }, []);
  if (state === 'active' || state === 'suspended')
    return (
      <>
        <div ref={preview} className="resume-view" inert aria-hidden="true" />
        {state === 'active' && children}
      </>
    );
  if (state === 'checking') return <LoadingTerritory />;
  return (
    <main className="overlay">
      <section className="modal" role="status">
        <h1>
          {state === 'unavailable'
            ? 'Please update your browser'
            : 'Game paused'}
        </h1>
        <p>
          {state === 'unavailable'
            ? 'This browser cannot safely open your saved game. Your progress is unchanged.'
            : 'Your game is open in another tab. Continue here to switch tabs.'}
        </p>
        <button className="primary-button" onClick={() => action.current()}>
          {state === 'unavailable' ? 'Retry' : 'Play here'}
        </button>
      </section>
    </main>
  );
}
