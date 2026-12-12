import { RUN_BUDGET, assessRunBudget } from "@scalelab/application";
import { runHybridSimulation, type HybridOptions } from "@scalelab/hybrid-engine";
import { ExecutionError, ValidationError } from "@scalelab/simulation-core";
import type { AnalysisFailure } from "../analytical-worker-protocol";
import type { RunRequest, RunResponse } from "./run-protocol";
import { summarizeRun } from "./summarize-run";

function describeFailure(error: unknown): AnalysisFailure {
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

/** What the worker does with a request: run the simulation to its end and summarize it. */
export function handleRunRequest(request: RunRequest): RunResponse {
  try {
    const everyRequest = request.everyRequest === true;
    if (everyRequest && assessRunBudget(request.input).level === "refused") {
      // The page checks this before it asks; a request that gets here anyway is not run.
      throw new ExecutionError(
        "RUN_BUDGET_EXCEEDED",
        "The run is larger than the limits for simulating every request.",
      );
    }
    // A busy threshold of zero puts every node in the discrete region. The engine is also told
    // how many events it may take, so that an estimate that was too low still ends in a stop.
    const options: HybridOptions = everyRequest
      ? { busyThreshold: 0, des: { maxEvents: RUN_BUDGET.engineMaxEvents } }
      : {};
    return {
      type: "summary",
      requestId: request.requestId,
      summary: summarizeRun(runHybridSimulation(request.input, options), request.input),
    };
  } catch (error) {
    return { type: "error", requestId: request.requestId, failure: describeFailure(error) };
  }
}
