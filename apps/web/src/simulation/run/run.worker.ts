import { handleRunRequest } from "./handle-run-request";
import type { RunRequest, RunResponse } from "./run-protocol";

/** The few members of a dedicated worker's global scope this file uses. */
interface WorkerScope {
  onmessage: ((event: { data: RunRequest }) => void) | null;
  postMessage(message: RunResponse): void;
}

// The DOM typings describe `self` as a window; inside a worker it is the worker scope.
const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  scope.postMessage(handleRunRequest(event.data));
};
