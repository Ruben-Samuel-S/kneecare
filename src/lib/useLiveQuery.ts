import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

export interface LiveQueryResult<T> {
  /** undefined while the first result is loading. */
  data: T | undefined;
  error: unknown;
}

/**
 * Re-runs a Dexie query whenever the tables it reads change.
 * `deps` work like useEffect deps: change them to run a different query.
 */
export function useLiveQuery<T>(
  query: () => Promise<T>,
  deps: readonly unknown[],
): LiveQueryResult<T> {
  const [state, setState] = useState<LiveQueryResult<T>>({ data: undefined, error: null });

  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: (data) => setState({ data, error: null }),
      error: (error: unknown) => setState((s) => ({ data: s.data, error })),
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps are the caller's
  }, deps);

  return state;
}
