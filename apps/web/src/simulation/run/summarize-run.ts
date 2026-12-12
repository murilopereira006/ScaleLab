import type { RunSummary } from "@scalelab/application";
import type { HybridResult } from "@scalelab/hybrid-engine";
import type { SimulationInput } from "@scalelab/simulation-core";

/**
 * Whether every component that carries load was simulated request by request: only then does a
 * request have a latency measured from its start to its end, and only then are percentiles of the
 * architecture something other than a statement about one part of it.
 */
function isEntirelySimulated(result: HybridResult, input: SimulationInput): boolean {
  const carriers = new Set(
    input.nodes.filter((node) => node.kind !== "traffic-generator").map((node) => node.id),
  );
  return result.nodes
    .filter((node) => carriers.has(node.nodeId))
    .every((node) => node.mode === "discrete");
}

/**
 * What a run is reduced to for comparing it with another. The mean latency is weighted by the
 * requests answered (for a part that is a flow it is an estimate). The percentiles are given
 * only when the whole architecture was simulated request by request; otherwise they are null and
 * marked unavailable, not replaced by the percentile of the part that was simulated.
 */
export function summarizeRun(result: HybridResult, input: SimulationInput): RunSummary {
  const arrived = result.classes.reduce((sum, entry) => sum + entry.requests, 0);
  const answered = result.classes.reduce((sum, entry) => sum + entry.completed, 0);
  const meanLatencyMs =
    answered > 0
      ? result.classes.reduce((sum, entry) => sum + entry.meanLatencyMs * entry.completed, 0) /
        answered
      : null;

  const regional = result.region?.classes ?? [];
  const regionalAnswered = regional.reduce((sum, entry) => sum + entry.completed, 0);
  const complete = isEntirelySimulated(result, input);
  const weighted = (pick: (entry: (typeof regional)[number]) => number) =>
    complete && regionalAnswered > 0
      ? regional.reduce((sum, entry) => sum + pick(entry) * entry.completed, 0) / regionalAnswered
      : null;

  const utilizations = result.nodes.flatMap((node) =>
    node.resources.map((resource) => resource.utilization).filter(Number.isFinite),
  );
  return {
    arrivedRequests: arrived,
    successfulRequests: Math.min(answered, arrived),
    meanLatencyMs: meanLatencyMs !== null && Number.isFinite(meanLatencyMs) ? meanLatencyMs : null,
    p95LatencyMs: weighted((entry) => entry.p95LatencyMs),
    p99LatencyMs: weighted((entry) => entry.p99LatencyMs),
    percentiles: complete && regionalAnswered > 0 ? "measured" : "unavailable",
    maxUtilization: utilizations.length === 0 ? null : Math.max(...utilizations),
  };
}
