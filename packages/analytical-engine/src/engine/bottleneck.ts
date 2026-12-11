import type { BottleneckReport } from "@scalelab/simulation-core";
import type { Headroom } from "./analytical-result";

/**
 * How far the load can grow: demand scales with the arrival rate, so the rate that fills the
 * bottleneck is the operating rate divided by its utilization.
 */
export function calculateHeadroom(
  operatingRatePerSecond: number,
  bottleneck: BottleneckReport | null,
): Headroom {
  if (
    bottleneck === null ||
    !Number.isFinite(bottleneck.utilization) ||
    operatingRatePerSecond === 0
  ) {
    return { maxSustainableRatePerSecond: null, factor: null };
  }
  const factor = 1 / bottleneck.utilization;
  return { maxSustainableRatePerSecond: operatingRatePerSecond * factor, factor };
}
