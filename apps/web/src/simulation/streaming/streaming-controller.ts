import { HYBRID_ENGINE_INFO, HybridSession } from "@scalelab/hybrid-engine";
import { ExecutionError, InterventionLog, ValidationError } from "@scalelab/simulation-core";
import type { AnalysisFailure } from "../analytical-worker-protocol";
import {
  DEFAULT_TELEMETRY,
  type StreamEvent,
  type StreamRequest,
  type StreamState,
  type StreamSummary,
} from "./streaming-protocol";

/** How the controller waits between steps. The worker gives it real timers; tests give it their own. */
export interface StepClock {
  schedule(delayMs: number, callback: () => void): number;
  cancel(handle: number): void;
  /** A reading of a monotonic clock, in milliseconds, to measure how long the work takes. */
  now(): number;
  /** JavaScript heap in use in bytes, or null where it cannot be known. */
  heapBytes(): number | null;
}

/** Fastest and slowest speeds accepted, in virtual milliseconds per real millisecond. */
export const MIN_SPEED = 0.001;

export function describeStreamFailure(error: unknown): AnalysisFailure {
  if (error instanceof ValidationError) {
    return { kind: "validation", message: error.message, issues: error.issues };
  }
  if (error instanceof ExecutionError) {
    return { kind: "execution", message: error.message, issues: [] };
  }
  return {
    kind: "unexpected",
    message: error instanceof Error ? error.message : String(error),
    issues: [],
  };
}

/**
 * Plays a hybrid run as a stream of steps, at a pace the page controls, and takes interventions
 * while it goes. It is plain logic with no worker in it: the worker file only connects its
 * messages and timers. One run at a time: starting another ends the one before.
 */
export class StreamingController {
  private session: HybridSession | null = null;
  private runId = 0;
  private state: StreamState = "done";
  private speed = 1;
  private stepMs = 100;
  private timer: number | null = null;
  private startedAtMs = 0;
  private computeMs = 0;

  constructor(
    private readonly emit: (event: StreamEvent) => void,
    private readonly clock: StepClock,
  ) {}

  handle(request: StreamRequest): void {
    switch (request.type) {
      case "start":
        this.start(request);
        return;
      case "pause":
        this.pause();
        return;
      case "resume":
        this.resume();
        return;
      case "speed":
        this.setSpeed(request.factor);
        return;
      case "intervene":
        this.intervene(request);
        return;
      case "cancel":
        this.cancel();
        return;
    }
  }

  private start(request: Extract<StreamRequest, { type: "start" }>): void {
    this.stopTimer();
    this.runId = request.runId;
    try {
      const interventions = InterventionLog.from(request.options?.interventions ?? []);
      const telemetry = request.options?.telemetry ?? DEFAULT_TELEMETRY;
      this.startedAtMs = this.clock.now();
      this.computeMs = 0;
      this.session = new HybridSession(request.input, {
        des: {
          traces: {
            probability: telemetry.traceProbability,
            capacity: telemetry.traceCapacity,
          },
          logs: {
            capacity: telemetry.logCapacity,
            maxPerCodePerSecond: telemetry.logLinesPerKindPerSecond,
          },
        },
        ...(request.options?.stepMs === undefined ? {} : { stepMs: request.options.stepMs }),
        interventions,
      });
      this.speed = this.validSpeed(request.options?.speed ?? 1);
      this.stepMs =
        request.options?.stepMs ??
        Math.min(100, Math.max(1, request.input.workload.durationMs / 10));
      this.state = "running";
      this.emit({ type: "started", runId: this.runId, snapshot: this.session.snapshot() });
      this.emitState();
      this.scheduleNext();
    } catch (error) {
      this.session = null;
      this.state = "done";
      this.emit({ type: "error", runId: this.runId, failure: describeStreamFailure(error) });
    }
  }

  private pause(): void {
    if (this.state !== "running") {
      return;
    }
    this.stopTimer();
    this.state = "paused";
    this.emitState();
  }

  private resume(): void {
    if (this.state !== "paused") {
      return;
    }
    this.state = "running";
    this.emitState();
    this.scheduleNext();
  }

  private setSpeed(factor: number): void {
    this.speed = this.validSpeed(factor);
    if (this.session !== null) {
      this.emitState();
    }
    if (this.state === "running") {
      // The next step waits as long as the new speed says.
      this.stopTimer();
      this.scheduleNext();
    }
  }

  private intervene(request: Extract<StreamRequest, { type: "intervene" }>): void {
    if (this.session === null || this.state === "done" || this.state === "cancelled") {
      this.emit({
        type: "intervention-rejected",
        runId: this.runId,
        failure: { kind: "execution", message: "There is no run to change.", issues: [] },
      });
      return;
    }
    try {
      this.session.intervene(request.intervention);
      this.emit({
        type: "intervened",
        runId: this.runId,
        interventionId: request.intervention.id,
        effectiveFromMs: this.session.timeMs,
      });
    } catch (error) {
      this.emit({
        type: "intervention-rejected",
        runId: this.runId,
        failure: describeStreamFailure(error),
      });
    }
  }

  private cancel(): void {
    if (this.session === null || this.state === "done" || this.state === "cancelled") {
      return;
    }
    this.stopTimer();
    this.session = null;
    this.state = "cancelled";
    this.emitState();
  }

  /** Runs one step and sends it, then waits for the next. */
  private tick(): void {
    this.timer = null;
    const session = this.session;
    if (session === null || this.state !== "running") {
      return;
    }
    try {
      const computeStart = this.clock.now();
      const frame = session.step();
      this.computeMs += this.clock.now() - computeStart;
      if (frame !== null) {
        this.emit({ type: "frame", runId: this.runId, frame });
      }
      this.emitTelemetry(session);
      this.emitDiagnostics(session);
      if (session.isDone) {
        const finishStart = this.clock.now();
        const result = session.finish();
        this.computeMs += this.clock.now() - finishStart;
        this.emitTelemetry(session);
        this.emitDiagnostics(session);
        const summary: StreamSummary = {
          seed: result.seed,
          frameCount: result.frames.length,
          classes: result.classes,
          nodes: result.nodes,
          replans: result.replans,
          interventions: result.interventions,
        };
        this.state = "done";
        this.session = null;
        this.emit({ type: "done", runId: this.runId, summary });
        this.emitState();
        return;
      }
      this.scheduleNext();
    } catch (error) {
      this.session = null;
      this.state = "done";
      this.emit({ type: "error", runId: this.runId, failure: describeStreamFailure(error) });
    }
  }

  private emitDiagnostics(session: HybridSession): void {
    const snapshot = session.snapshot();
    this.emit({
      type: "diagnostics",
      runId: this.runId,
      diagnostics: {
        engine: HYBRID_ENGINE_INFO,
        stepsRun: snapshot.stepIndex,
        stepCount: snapshot.stepCount,
        virtualMs: snapshot.timeMs,
        wallMs: this.clock.now() - this.startedAtMs,
        computeMs: this.computeMs,
        eventsProcessed: session.eventsProcessed,
        heapBytes: this.clock.heapBytes(),
      },
    });
  }

  private emitTelemetry(session: HybridSession): void {
    const { traces, logs } = session.drainTelemetry();
    if (traces.length > 0 || logs.length > 0) {
      this.emit({ type: "telemetry", runId: this.runId, traces, logs });
    }
  }

  private scheduleNext(): void {
    const delayMs = Number.isFinite(this.speed) ? this.stepMs / this.speed : 0;
    this.timer = this.clock.schedule(delayMs, () => {
      this.tick();
    });
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      this.clock.cancel(this.timer);
      this.timer = null;
    }
  }

  private validSpeed(factor: number): number {
    return Number.isNaN(factor) || factor < MIN_SPEED ? MIN_SPEED : factor;
  }

  private emitState(): void {
    this.emit({ type: "state", runId: this.runId, state: this.state, speed: this.speed });
  }
}
