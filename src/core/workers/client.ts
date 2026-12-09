import { AnalysisHost, type AnalysisRequest, type AnalysisResponse } from './analysisHost';

/** The part of Worker the app uses, so an in-process fallback can stand in for it. */
export interface AnalysisWorkerLike {
  postMessage(msg: AnalysisRequest): void;
  addEventListener(type: 'message', listener: (e: MessageEvent<AnalysisResponse>) => void): void;
  removeEventListener(type: 'message', listener: (e: MessageEvent<AnalysisResponse>) => void): void;
  terminate(): void;
}

/** Start the analysis worker (bundled by Vite as an ES module worker). */
export function createAnalysisWorker(): Worker {
  return new Worker(new URL('./analysis.worker.ts', import.meta.url), {
    type: 'module',
    name: 'kneecare-analysis',
  });
}

/**
 * Same messages as the worker, handled on the main thread (tests, or browsers without
 * module workers). Replies are delivered asynchronously, like a real worker.
 */
export function createInlineAnalysisWorker(): AnalysisWorkerLike {
  const host = new AnalysisHost();
  const listeners = new Set<(e: MessageEvent<AnalysisResponse>) => void>();
  let closed = false;
  return {
    postMessage(msg) {
      const replies = host.handle(msg);
      setTimeout(() => {
        if (closed) return;
        for (const data of replies) {
          for (const l of listeners) l({ data } as MessageEvent<AnalysisResponse>);
        }
      }, 0);
    },
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
    terminate() {
      closed = true;
      listeners.clear();
    },
  };
}

/** Typed postMessage. */
export function sendToAnalysis(worker: AnalysisWorkerLike, msg: AnalysisRequest): void {
  worker.postMessage(msg);
}

/** Typed message listener; returns an unsubscribe function. */
export function onAnalysisMessage(
  worker: AnalysisWorkerLike,
  listener: (msg: AnalysisResponse) => void,
): () => void {
  const handler = (e: MessageEvent<AnalysisResponse>) => listener(e.data);
  worker.addEventListener('message', handler);
  return () => worker.removeEventListener('message', handler);
}
