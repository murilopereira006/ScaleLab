import type {
  HybridFrame,
  HybridResult,
  HybridSnapshot,
  ReplanEvent,
} from "@scalelab/hybrid-engine";
import type { Intervention, SimulationInput } from "@scalelab/simulation-core";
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
      };
    }
  | { readonly type: "pause" }
  | { readonly type: "resume" }
  /** Virtual milliseconds per real millisecond: 1 is real time, `Infinity` is as fast as it goes. */
  | { readonly type: "speed"; readonly factor: number }
  | { readonly type: "intervene"; readonly intervention: Intervention }
  | { readonly type: "cancel" };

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
