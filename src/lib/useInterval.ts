import { useEffect, useRef } from 'react';

/** Calls the latest `callback` every `ms` while `enabled` (for slow UI polling, not samples). */
export function useInterval(callback: () => void, ms: number, enabled = true): void {
  const cb = useRef(callback);
  useEffect(() => {
    cb.current = callback;
  });
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => cb.current(), ms);
    return () => window.clearInterval(id);
  }, [ms, enabled]);
}
