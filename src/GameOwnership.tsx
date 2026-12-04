import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { LoadingTerritory } from './LoadingTerritory';
import { storageSet } from './storage';
import { BEFORE_GAME_RELEASE_EVENT, setGameOwnership } from './gameOwnership';

const LOCK = 'cat-territory-active-game-v1';
const SIGNAL = 'cat-territory-tab-transfer-v1';
type State = 'checking' | 'active' | 'waiting' | 'unavailable';
type Signal = { type: 'request' | 'released'; target: string; nonce: string };
const messageId = () =>
  crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

// Keep every game mutation under one browser-managed lock, including React
// cleanup saves. Storage messages only request a transfer; they grant no lease.
export function GameOwnership({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('checking');
  const action = useRef<() => void>(() => undefined);
  useEffect(() => {
    let cancelled = false;
    let suspended = document.visibilityState === 'hidden';
    let claiming = false;
    let pendingRequest: string | undefined;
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
    const claim = () =>
      new Promise<boolean>((resolve) => {
        if (cancelled || suspended || claiming || release) {
          resolve(Boolean(release));
          return;
        }
        if (!navigator.locks) {
          setState('unavailable');
          resolve(false);
          return;
        }
        claiming = true;
        try {
          lease = navigator.locks
            .request(LOCK, { ifAvailable: true }, async (lock) => {
              claiming = false;
              if (cancelled || suspended) {
                resolve(false);
                return;
              }
              if (!lock) {
                setState('waiting');
                resolve(false);
                return;
              }
              await new Promise<void>((unlock) => {
                release = unlock;
                pendingRequest = undefined;
                setGameOwnership(true);
                setState('active');
                resolve(true);
              });
            })
            .catch(() => {
              claiming = false;
              if (!cancelled) setState('unavailable');
              resolve(false);
            });
        } catch {
          claiming = false;
          setState('unavailable');
          resolve(false);
        }
      });
    const yieldGame = async (request?: Signal) => {
      if (!release) return;
      const unlock = release,
        held = lease;
      release = undefined;
      window.dispatchEvent(new Event(BEFORE_GAME_RELEASE_EVENT));
      setGameOwnership(false);
      // Unmount synchronously: the old controller and persistence effects must
      // finish before another tab can read or write the shared game.
      flushSync(() => setState('waiting'));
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
        message.type === 'released' &&
        message.target === id &&
        message.nonce === pendingRequest
      )
        void claim();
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
      clearTimeout(retry);
      void claim().then((owned) => {
        if (!owned && !cancelled && !suspended && navigator.locks) {
          pendingRequest = messageId();
          send('request', id, pendingRequest);
          // The owner may have closed after our first attempt, without replying.
          retry = window.setTimeout(() => {
            void claim();
          }, 150);
        }
      });
    };
    // StrictMode immediately tears down its first effect. Do not enqueue that
    // cancelled effect's request ahead of the live owner's request.
    queueMicrotask(() => {
      void claim();
    });
    return () => {
      cancelled = true;
      clearTimeout(retry);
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
  if (state === 'active') return children;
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
