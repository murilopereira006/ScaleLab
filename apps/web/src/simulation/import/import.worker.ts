import { handleImportRequest } from "./handle-import-request";
import type { ImportRequest, ImportResponse } from "./import-protocol";

/** The few members of a dedicated worker's global scope this file uses. */
interface WorkerScope {
  onmessage: ((event: { data: ImportRequest }) => void) | null;
  postMessage(message: ImportResponse): void;
}

// The DOM typings describe `self` as a window; inside a worker it is the worker scope.
const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  void handleImportRequest(event.data).then((response) => {
    scope.postMessage(response);
  });
};
