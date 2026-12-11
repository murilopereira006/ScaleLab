import type { Intervention, SimulationInput } from "@scalelab/simulation-core";
import type { StreamEvent, StreamRequest } from "./streaming-protocol";

/** The part of a `Worker` the client uses, so tests can provide a stand-in. */
export interface StreamWorkerLike {
  postMessage(message: StreamRequest): void;
  terminate(): void;
  addEventListener(type: "message", listener: (event: { data: StreamEvent }) => void): void;
  addEventListener(type: "error", listener: (event: { message?: string }) => void): void;
}

export type StreamListener = (event: StreamEvent) => void;

/**
 * The page's side of the streaming worker: starts a run, controls its pace, changes it while it
 * goes and receives its steps. Events of a run that was replaced are not delivered.
 */
export class StreamingWorkerClient {
  private worker: StreamWorkerLike | null = null;
  private listener: StreamListener | null = null;
  private currentRunId = 0;

  constructor(private readonly createWorker: () => StreamWorkerLike) {}

  /** Starts a run. The one before it, if any, ends. Returns the id of the new run. */
  start(
    input: SimulationInput,
    options: Extract<StreamRequest, { type: "start" }>["options"],
    listener: StreamListener,
  ): number {
    this.currentRunId += 1;
    this.listener = listener;
    this.ensureWorker().postMessage({
      type: "start",
      runId: this.currentRunId,
      input,
      ...(options === undefined ? {} : { options }),
    });
    return this.currentRunId;
  }

  pause(): void {
    this.send({ type: "pause" });
  }

  resume(): void {
    this.send({ type: "resume" });
  }

  /** Virtual milliseconds per real millisecond. */
  setSpeed(factor: number): void {
    this.send({ type: "speed", factor });
  }

  intervene(intervention: Intervention): void {
    this.send({ type: "intervene", intervention });
  }

  /** Asks the run to stop; it does so between two steps. */
  cancel(): void {
    this.send({ type: "cancel" });
  }

  /** Ends the worker at once, whatever it is doing. */
  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.listener = null;
  }

  private send(request: StreamRequest): void {
    this.worker?.postMessage(request);
  }

  private ensureWorker(): StreamWorkerLike {
    if (this.worker !== null) {
      return this.worker;
    }
    const worker = this.createWorker();
    worker.addEventListener("message", (event) => {
      if (event.data.runId === this.currentRunId) {
        this.listener?.(event.data);
      }
    });
    worker.addEventListener("error", (event) => {
      this.listener?.({
        type: "error",
        runId: this.currentRunId,
        failure: {
          kind: "unexpected",
          message: event.message ?? "The simulation worker failed",
          issues: [],
        },
      });
      this.worker?.terminate();
      this.worker = null;
    });
    this.worker = worker;
    return worker;
  }
}
