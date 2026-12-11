import { AnalyticalWorkerClient, type WorkerLike } from "./analytical-worker-client";

/** Starts the real worker. Vite bundles the worker file referenced by the URL. */
function createAnalyticalWorker(): WorkerLike {
  return new Worker(new URL("./analytical.worker.ts", import.meta.url), { type: "module" });
}

/** The client the application uses. */
export function createAnalyticalWorkerClient(): AnalyticalWorkerClient {
  return new AnalyticalWorkerClient(createAnalyticalWorker);
}
