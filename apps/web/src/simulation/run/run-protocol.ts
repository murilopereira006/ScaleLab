import type { RunSummary } from "@scalelab/application";
import type { SimulationInput } from "@scalelab/simulation-core";
import type { AnalysisFailure } from "../analytical-worker-protocol";

/** Asks the worker to run a whole simulation and send back what it measured. */
export interface RunRequest {
  readonly type: "run";
  readonly requestId: number;
  readonly input: SimulationInput;
  /**
   * Simulate every request from start to end, whatever the load, so that the run measures the
   * percentiles of the whole path. Slower than the default, which estimates what is idle.
   */
  readonly everyRequest?: boolean;
}

export type RunResponse =
  | { readonly type: "summary"; readonly requestId: number; readonly summary: RunSummary }
  | { readonly type: "error"; readonly requestId: number; readonly failure: AnalysisFailure };
