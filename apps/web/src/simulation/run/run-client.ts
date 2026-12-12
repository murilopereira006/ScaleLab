import type { RunSummary } from "@scalelab/application";
import type { SimulationInput } from "@scalelab/simulation-core";
import type { RunRequest, RunResponse } from "./run-protocol";

/** The few members of a worker the client uses, so that a test can stand in for it. */
export interface RunWorkerLike {
  postMessage(message: RunRequest): void;
  terminate(): void;
  addEventListener(type: "message", listener: (event: { data: RunResponse }) => void): void;
  addEventListener(type: "error", listener: (event: { message?: string }) => void): void;
}

/** A run that did not finish: the engine refused the input, or the worker failed. */
export class RunFailedError extends Error {}

/**
 * A run that the engine stopped on one of its limits, or that was refused for its size. It has
 * no result: nothing measured by it may be used to approve a challenge or an objective.
 */
export class RunIncompleteError extends RunFailedError {}

/**
 * Runs a simulation in a worker of its own, and ends the worker when it is done, so that a
 * comparison of two architectures never blocks the page and leaves nothing behind. `cancel`
 * ends a run that is still going.
 */
export class RunClient {
  private current: { worker: RunWorkerLike; reject: (error: Error) => void } | null = null;
  private nextId = 1;

  constructor(private readonly createWorker: () => RunWorkerLike) {}

  run(
    input: SimulationInput,
    options: { readonly everyRequest?: boolean } = {},
  ): Promise<RunSummary> {
    this.cancel();
    const requestId = this.nextId;
    this.nextId += 1;
    const worker = this.createWorker();
    return new Promise<RunSummary>((resolve, reject) => {
      this.current = { worker, reject };
      const finish = () => {
        worker.terminate();
        if (this.current?.worker === worker) {
          this.current = null;
        }
      };
      worker.addEventListener("message", (event) => {
        if (event.data.requestId !== requestId) {
          return;
        }
        finish();
        if (event.data.type === "summary") {
          resolve(event.data.summary);
        } else {
          reject(
            event.data.failure.kind === "execution"
              ? new RunIncompleteError(event.data.failure.message)
              : new RunFailedError(event.data.failure.message),
          );
        }
      });
      worker.addEventListener("error", (event) => {
        finish();
        reject(new RunFailedError(event.message ?? "The simulation worker failed."));
      });
      worker.postMessage({
        type: "run",
        requestId,
        input,
        ...(options.everyRequest === true ? { everyRequest: true } : {}),
      });
    });
  }

  /** Ends the run that is going, if any: its promise is rejected. */
  cancel(): void {
    const running = this.current;
    this.current = null;
    if (running !== null) {
      running.worker.terminate();
      running.reject(new RunFailedError("The simulation was cancelled."));
    }
  }
}

/** The client the application uses. Vite bundles the worker file referenced by the URL. */
export function createRunClient(): RunClient {
  return new RunClient(
    () =>
      new Worker(new URL("./run.worker.ts", import.meta.url), {
        type: "module",
      }),
  );
}
