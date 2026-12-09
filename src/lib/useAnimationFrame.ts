import { useEffect, useRef } from 'react';

/**
 * Calls `callback` on every animation frame while mounted (and `enabled`). The latest
 * callback is always used, so it can read fresh props without restarting the loop.
 */
export function useAnimationFrame(callback: (now: number) => void, enabled = true): void {
  const cb = useRef(callback);
  useEffect(() => {
    cb.current = callback;
  });

  useEffect(() => {
    if (!enabled || typeof requestAnimationFrame === 'undefined') return;
    let id = 0;
    const loop = (now: number) => {
      cb.current(now);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [enabled]);
}
