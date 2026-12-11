import type { AnalyticalResult } from "@scalelab/analytical-engine";
import type { SimulationInput } from "@scalelab/simulation-core";
import type {
  AnalysisFailure,
  AnalyzeRequest,
  AnalyzeResponse,
} from "./analytical-worker-protocol";

/** The part of a `Worker` the client uses, so tests can provide a stand-in. */
export interface WorkerLike {
  postMessage(message: AnalyzeRequest): void;
  terminate(): void;
  addEventListener(type: "message", listener: (event: { data: AnalyzeResponse }) => void): void;
  addEventListener(type: "error", listener: (event: { message?: string }) => void): void;
}

/** The analysis was cancelled, by `cancel` or because a newer request replaced it. */
export class AnalysisCancelledError extends Error {
  constructor() {
    super("The analysis was cancelled");
    this.name = "AnalysisCancelledError";
  }
}

/** The analysis ran and failed. */
export class AnalysisFailedError extends Error {
  readonly failure: AnalysisFailure;

  constructor(failure: AnalysisFailure) {
    super(failure.message);
    this.name = "AnalysisFailedError";
    this.failure = failure;
  }
}

interface PendingRequest {
  readonly requestId: number;
  readonly resolve: (result: AnalyticalResult) => void;
  readonly reject: (error: Error) => void;
}

/**
 * Runs the analytical engine in a web worker so that heavy analyses never block the interface.
 * Only one analysis is in flight: starting another cancels the previous one. Cancelling stops
 * the computation for real, by ending the worker and starting a fresh one on the next request.
 */
export class AnalyticalWorkerClient {
  private worker: WorkerLike | null = null;
  private pending: PendingRequest | null = null;
  private nextRequestId = 1;

  constructor(private readonly createWorker: () => WorkerLike) {}

  run(input: SimulationInput): Promise<AnalyticalResult> {
    this.cancel();
    const worker = this.ensureWorker();
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;
    return new Promise<AnalyticalResult>((resolve, reject) => {
      this.pending = { requestId, resolve, reject };
      worker.postMessage({ type: "analyze", requestId, input });
    });
  }

  /** Stops the analysis in progress, if any. Its promise rejects with `AnalysisCancelledError`. */
  cancel(): void {
    const pending = this.pending;
    if (pending === null) {
      return;
    }
    this.pending = null;
    this.discardWorker();
    pending.reject(new AnalysisCancelledError());
  }

  /** Releases the worker. */
  dispose(): void {
    this.cancel();
    this.discardWorker();
  }

  private ensureWorker(): WorkerLike {
    if (this.worker !== null) {
      return this.worker;
    }
    const worker = this.createWorker();
    worker.addEventListener("message", (event) => {
      this.handleResponse(event.data);
    });
    worker.addEventListener("error", (event) => {
      this.handleCrash(event.message ?? "The analysis worker failed");
    });
    this.worker = worker;
    return worker;
  }

  private discardWorker(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  private handleResponse(response: AnalyzeResponse): void {
    const pending = this.pending;
    if (pending?.requestId !== response.requestId) {
      return;
    }
    this.pending = null;
    if (response.type === "result") {
      pending.resolve(response.result);
    } else {
      pending.reject(new AnalysisFailedError(response.failure));
    }
  }

  private handleCrash(message: string): void {
    const pending = this.pending;
    this.pending = null;
    this.discardWorker();
    pending?.reject(new AnalysisFailedError({ kind: "unexpected", message, issues: [] }));
  }
}
