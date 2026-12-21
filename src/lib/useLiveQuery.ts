import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

export interface LiveQueryResult<T> {
  /** undefined while the first result is loading. */
  data: T | undefined;
  /** Why the query failed, or null. `data` keeps the last good result. */
  error: unknown;
}

type Deps = readonly unknown[];
const sameDeps = (a: Deps, b: Deps) =>
  a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

/**
 * Re-runs a Dexie query whenever the tables it reads change.
 * `deps` work like useEffect deps: change them to run a different query. The old query's
 * result is never returned for the new deps (no flash of the previous patient's data).
 */
export function useLiveQuery<T>(query: () => Promise<T>, deps: Deps): LiveQueryResult<T> {
  const [state, setState] = useState<LiveQueryResult<T> & { deps: Deps }>({
    data: undefined,
    error: null,
    deps,
  });

  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: (data) => setState({ data, error: null, deps }),
      error: (error: unknown) =>
        setState((s) => ({ data: sameDeps(s.deps, deps) ? s.data : undefined, error, deps })),
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps are the caller's
  }, deps);

  return sameDeps(state.deps, deps) ? state : { data: undefined, error: null };
}
