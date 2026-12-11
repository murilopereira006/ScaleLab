import type {
  HybridFrame,
  HybridResult,
  HybridSnapshot,
  ReplanEvent,
} from "@scalelab/hybrid-engine";
import type {
  EngineInfo,
  Intervention,
  RequestTrace,
  SimulationInput,
  SyntheticLogEntry,
} from "@scalelab/simulation-core";
import type { AnalysisFailure } from "../analytical-worker-protocol";

/** What the page asks of the streaming worker. */
export type StreamRequest =
  | {
      readonly type: "start";
      /** Identifies the run, so that what a run that was replaced sends is ignored. */
      readonly runId: number;
      readonly input: SimulationInput;
      readonly options?: {
        readonly stepMs?: number;
        /** Interventions the run has from the start. */
        readonly interventions?: readonly Intervention[];
        /** Virtual milliseconds that pass per real millisecond. Default 1. */
        readonly speed?: number;
        /** What the discrete region records besides the steps. */
        readonly telemetry?: TelemetrySettings;
      };
    }
  | { readonly type: "pause" }
  | { readonly type: "resume" }
  /** Virtual milliseconds per real millisecond: 1 is real time, `Infinity` is as fast as it goes. */
  | { readonly type: "speed"; readonly factor: number }
  | { readonly type: "intervene"; readonly intervention: Intervention }
  | { readonly type: "cancel" };

/** How much of the request-level telemetry the run collects. */
export interface TelemetrySettings {
  /** Share of the requests traced, from 0 to 1. */
  readonly traceProbability: number;
  /** Traces the region keeps between two steps. */
  readonly traceCapacity: number;
  /** Lines of the synthetic log the region keeps between two steps. */
  readonly logCapacity: number;
  /** Lines of one kind kept per second of virtual time. */
  readonly logLinesPerKindPerSecond: number;
}

export const DEFAULT_TELEMETRY: TelemetrySettings = {
  traceProbability: 0.1,
  traceCapacity: 200,
  logCapacity: 500,
  logLinesPerKindPerSecond: 20,
};

/**
 * What it took to run the simulation so far, for the diagnostics panel. Measures of the work of
 * the engine in the worker: they say nothing about the system being simulated.
 */
export interface EngineDiagnostics {
  /** The engine that runs the simulation, with its version and the versions of its models. */
  readonly engine: EngineInfo;
  readonly stepsRun: number;
  readonly stepCount: number;
  /** Virtual time reached, in milliseconds. */
  readonly virtualMs: number;
  /** Real time since the run started, in milliseconds, pauses included. */
  readonly wallMs: number;
  /** Real time spent computing steps, in milliseconds, pauses and waits excluded. */
  readonly computeMs: number;
  /** Discrete events the engine processed, across its stretches. */
  readonly eventsProcessed: number;
  /** JavaScript heap of the worker in bytes, or null where the browser does not tell. */
  readonly heapBytes: number | null;
}

export type StreamState = "running" | "paused" | "done" | "cancelled";

/** What is left of a finished run once its steps have been sent: totals, not steps. */
export interface StreamSummary {
  readonly seed: number;
  readonly frameCount: number;
  readonly classes: HybridResult["classes"];
  readonly nodes: HybridResult["nodes"];
  readonly replans: readonly ReplanEvent[];
  readonly interventions: readonly Intervention[];
}

/**
 * What the worker sends. Everything in it is aggregated: a step of the run (rates, counts,
 * utilization per node and per class), never the events or the requests of the simulation.
 */
export type StreamEvent =
  | { readonly type: "started"; readonly runId: number; readonly snapshot: HybridSnapshot }
  | { readonly type: "frame"; readonly runId: number; readonly frame: HybridFrame }
  | {
      /**
       * What the discrete region wrote since the last step: sampled traces and synthetic log
       * lines, bounded and rate limited. Never the events of the simulation.
       */
      readonly type: "telemetry";
      readonly runId: number;
      readonly traces: readonly RequestTrace[];
      readonly logs: readonly SyntheticLogEntry[];
    }
  | {
      readonly type: "diagnostics";
      readonly runId: number;
      readonly diagnostics: EngineDiagnostics;
    }
  | {
      readonly type: "state";
      readonly runId: number;
      readonly state: StreamState;
      readonly speed: number;
    }
  | {
      readonly type: "intervened";
      readonly runId: number;
      readonly interventionId: string;
      /** The intervention takes effect at the start of the step that begins at this time. */
      readonly effectiveFromMs: number;
    }
  | {
      readonly type: "intervention-rejected";
      readonly runId: number;
      readonly failure: AnalysisFailure;
    }
  | { readonly type: "done"; readonly runId: number; readonly summary: StreamSummary }
  | { readonly type: "error"; readonly runId: number; readonly failure: AnalysisFailure };
