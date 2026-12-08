// Analysis Web Worker (plan 4.2): stride segmentation, metrics and faults off the UI thread.
// All logic lives in AnalysisHost; this file only connects it to the worker's messages.
import { AnalysisHost, type AnalysisRequest } from './analysisHost';

const host = new AnalysisHost();
const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (e: MessageEvent<AnalysisRequest>) => {
  for (const response of host.handle(e.data)) ctx.postMessage(response);
};
