import { analyzeArchitecture } from "@scalelab/analytical-engine";
import { ExecutionError, ValidationError } from "@scalelab/simulation-core";
import type {
  AnalysisFailure,
  AnalyzeRequest,
  AnalyzeResponse,
} from "./analytical-worker-protocol";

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

/**
 * What the worker does with a request: run the engine and package the outcome. It is a plain
 * function so it can be tested without a worker; the worker file only wires it to messages.
 */
export function handleAnalyticalRequest(request: AnalyzeRequest): AnalyzeResponse {
  try {
    return {
      type: "result",
      requestId: request.requestId,
      result: analyzeArchitecture(request.input),
    };
  } catch (error) {
    return { type: "error", requestId: request.requestId, failure: describeFailure(error) };
  }
}
