import type { CostSummary, RunSummary } from "@scalelab/application";

export const SCENARIO_METRICS = [
  "success-ratio",
  "latency-mean-ms",
  "latency-p95-ms",
  "max-utilization",
  "cost-period",
  "cost-per-million-requests",
] as const;
export type ScenarioMetric = (typeof SCENARIO_METRICS)[number];

/** Which way is better for each metric. */
const BEST: Readonly<Record<ScenarioMetric, "highest" | "lowest">> = {
  "success-ratio": "highest",
  "latency-mean-ms": "lowest",
  "latency-p95-ms": "lowest",
  "max-utilization": "lowest",
  "cost-period": "lowest",
  "cost-per-million-requests": "lowest",
};

export function metricsOfRun(
  summary: RunSummary,
  cost: CostSummary | null,
): Readonly<Record<ScenarioMetric, number | null>> {
  return {
    "success-ratio":
      summary.arrivedRequests === 0 ? null : summary.successfulRequests / summary.arrivedRequests,
    "latency-mean-ms": summary.meanLatencyMs,
    "latency-p95-ms": summary.p95LatencyMs,
    "max-utilization": summary.maxUtilization,
    "cost-period": cost?.period ?? null,
    "cost-per-million-requests": cost?.perMillionSuccessfulRequests ?? null,
  };
}

/**
 * The columns that hold the best value of a metric: the highest or the lowest, among those that
 * were measured. Several can tie, and none is best when fewer than two were measured, since a
 * comparison needs something to be compared with.
 */
export function bestColumns(
  metric: ScenarioMetric,
  values: readonly (number | null)[],
): readonly number[] {
  const measured = values.flatMap((value, index) => (value === null ? [] : [{ value, index }]));
  if (measured.length < 2) {
    return [];
  }
  const target =
    BEST[metric] === "highest"
      ? Math.max(...measured.map((entry) => entry.value))
      : Math.min(...measured.map((entry) => entry.value));
  const winners = measured.filter((entry) => entry.value === target).map((entry) => entry.index);
  return winners.length === measured.length ? [] : winners;
}
