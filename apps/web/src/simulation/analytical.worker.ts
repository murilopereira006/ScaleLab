import type { AnalyzeRequest, AnalyzeResponse } from "./analytical-worker-protocol";
import { handleAnalyticalRequest } from "./handle-analytical-request";

/** The few members of a dedicated worker's global scope this file uses. */
interface WorkerScope {
  onmessage: ((event: { data: AnalyzeRequest }) => void) | null;
  postMessage(message: AnalyzeResponse): void;
}

// The DOM typings describe `self` as a window; inside a worker it is the worker scope.
const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  scope.postMessage(handleAnalyticalRequest(event.data));
};
