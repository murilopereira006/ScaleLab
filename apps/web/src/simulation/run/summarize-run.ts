import type { RunSummary } from "@scalelab/application";
import type { HybridResult } from "@scalelab/hybrid-engine";

/**
 * What a run is reduced to for comparing it with another. The mean latency is weighted by the
 * requests answered; the percentiles exist only for the part simulated request by request, and
 * are left out (null) when the whole run was a flow.
 */
export function summarizeRun(result: HybridResult): RunSummary {
  const arrived = result.classes.reduce((sum, entry) => sum + entry.requests, 0);
  const answered = result.classes.reduce((sum, entry) => sum + entry.completed, 0);
  const meanLatencyMs =
    answered > 0
      ? result.classes.reduce((sum, entry) => sum + entry.meanLatencyMs * entry.completed, 0) /
        answered
      : null;

  const regional = result.region?.classes ?? [];
  const regionalAnswered = regional.reduce((sum, entry) => sum + entry.completed, 0);
  const weighted = (pick: (entry: (typeof regional)[number]) => number) =>
    regionalAnswered > 0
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
    maxUtilization: utilizations.length === 0 ? null : Math.max(...utilizations),
  };
}
