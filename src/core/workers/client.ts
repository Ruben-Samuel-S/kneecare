import type { AnalysisRequest, AnalysisResponse } from './analysisHost';

/** Start the analysis worker (bundled by Vite as an ES module worker). */
export function createAnalysisWorker(): Worker {
  return new Worker(new URL('./analysis.worker.ts', import.meta.url), {
    type: 'module',
    name: 'kneecare-analysis',
  });
}

/** Typed postMessage. */
export function sendToAnalysis(worker: Worker, msg: AnalysisRequest): void {
  worker.postMessage(msg);
}

/** Typed message listener; returns an unsubscribe function. */
export function onAnalysisMessage(
  worker: Worker,
  listener: (msg: AnalysisResponse) => void,
): () => void {
  const handler = (e: MessageEvent<AnalysisResponse>) => listener(e.data);
  worker.addEventListener('message', handler);
  return () => worker.removeEventListener('message', handler);
}
