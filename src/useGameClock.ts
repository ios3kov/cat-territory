import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

type SavedClock = { seconds: number; started: boolean };

// Count wall time without rendering ticks while the tab is hidden.
export function useGameClock(
  initial: SavedClock | null | undefined,
  stopped: boolean,
) {
  const [seconds, setSeconds] = useState(initial?.seconds ?? 0);
  const [started, setStarted] = useState(initial?.started ?? false);
  const clock = useRef({
    elapsed: seconds,
    started,
    stopped,
    startedAt: Date.now() - seconds * 1000,
  });
  const readSeconds = useCallback((now = Date.now()) => {
    const current = clock.current;
    return current.started && !current.stopped
      ? Math.max(0, Math.floor((now - current.startedAt) / 1000))
      : current.elapsed;
  }, []);
  useLayoutEffect(() => {
    if (clock.current.stopped === stopped) return;
    // Freeze the current wall time, not the last rendered tick.
    clock.current.elapsed = readSeconds();
    clock.current.stopped = stopped;
    if (!stopped)
      clock.current.startedAt = Date.now() - clock.current.elapsed * 1000;
  }, [stopped, readSeconds]);
  const stop = useCallback(() => {
    clock.current.elapsed = readSeconds();
    clock.current.stopped = true;
    return clock.current.elapsed;
  }, [readSeconds]);
  const start = useCallback(() => {
    const current = clock.current;
    if (current.started) return;
    current.elapsed = readSeconds();
    current.started = true;
    current.startedAt = Date.now() - current.elapsed * 1000;
    setStarted(true);
  }, [readSeconds]);
  const restore = useCallback((elapsed = 0, running = false) => {
    clock.current.elapsed = elapsed;
    clock.current.started = running;
    clock.current.startedAt = Date.now() - elapsed * 1000;
    setSeconds(elapsed);
    setStarted(running);
  }, []);
  useEffect(() => {
    const update = () => {
      if (stopped || document.visibilityState === 'visible')
        setSeconds(readSeconds());
    };
    update();
    if (!started || stopped) return;
    const timer = window.setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [started, stopped, readSeconds]);
  return { seconds, started, readSeconds, start, stop, restore };
}
