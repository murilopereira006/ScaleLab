import { StreamingWorkerClient, type StreamWorkerLike } from "./streaming-worker-client";

/** Starts the real worker. Vite bundles the worker file referenced by the URL. */
function createStreamingWorker(): StreamWorkerLike {
  return new Worker(new URL("./streaming.worker.ts", import.meta.url), { type: "module" });
}

/** The client the application uses. */
export function createStreamingWorkerClient(): StreamingWorkerClient {
  return new StreamingWorkerClient(createStreamingWorker);
}
