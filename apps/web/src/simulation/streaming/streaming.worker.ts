import { StreamingController } from "./streaming-controller";
import type { StreamEvent, StreamRequest } from "./streaming-protocol";

/** The few members of a dedicated worker's global scope this file uses. */
interface WorkerScope {
  onmessage: ((event: { data: StreamRequest }) => void) | null;
  postMessage(message: StreamEvent): void;
}

/** Chromium reports the JavaScript heap here; other browsers do not have it. */
interface PerformanceWithMemory extends Performance {
  readonly memory?: { readonly usedJSHeapSize: number };
}

// The DOM typings describe `self` as a window; inside a worker it is the worker scope.
const scope = self as unknown as WorkerScope;

const controller = new StreamingController(
  (event) => {
    scope.postMessage(event);
  },
  {
    schedule: (delayMs, callback) => setTimeout(callback, delayMs),
    cancel: (handle) => {
      clearTimeout(handle);
    },
    now: () => performance.now(),
    heapBytes: () => (performance as PerformanceWithMemory).memory?.usedJSHeapSize ?? null,
  },
);

scope.onmessage = (event) => {
  controller.handle(event.data);
};
