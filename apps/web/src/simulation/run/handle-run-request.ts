import { runHybridSimulation } from "@scalelab/hybrid-engine";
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
    return {
      type: "summary",
      requestId: request.requestId,
      summary: summarizeRun(
        runHybridSimulation(
          request.input,
          // A busy threshold of zero puts every node in the discrete region.
          request.everyRequest === true ? { busyThreshold: 0 } : {},
        ),
        request.input,
      ),
    };
  } catch (error) {
    return { type: "error", requestId: request.requestId, failure: describeFailure(error) };
  }
}
