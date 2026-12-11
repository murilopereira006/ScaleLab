import {
  classifyUtilization,
  type BottleneckReport,
  type NodeMetrics,
  type ResourceKind,
  type ResourceUsage,
  type UtilizationStatus,
} from "@scalelab/simulation-core";
import type { Headroom } from "./analytical-result";

/** The most loaded of a set of resources, or null when none carries any load. */
export function findWorstResource(resources: readonly ResourceUsage[]): ResourceUsage | null {
  let worst: ResourceUsage | null = null;
  for (const usage of resources) {
    if (usage.utilization > 0 && (worst === null || usage.utilization > worst.utilization)) {
      worst = usage;
    }
  }
  return worst;
}

/** Status of a node: that of its most loaded resource. */
export function summarizeNodeStatus(resources: readonly ResourceUsage[]): {
  readonly worstResource: ResourceKind | null;
  readonly status: UtilizationStatus;
} {
  const worst = findWorstResource(resources);
  return worst === null
    ? { worstResource: null, status: "idle" }
    : { worstResource: worst.resource, status: classifyUtilization(worst.utilization) };
}

/**
 * The resource that limits the whole architecture: the most loaded one across every node. Since
 * demand grows in proportion to the arrival rate, the resource at the highest utilization is the
 * first to saturate as traffic rises.
 */
export function detectBottleneck(nodes: readonly NodeMetrics[]): BottleneckReport | null {
  let finite: BottleneckReport | null = null;
  let infinite: BottleneckReport | null = null;
  for (const node of nodes) {
    const worst = findWorstResource(node.resources);
    if (worst === null) {
      continue;
    }
    const candidate = {
      nodeId: node.nodeId,
      resource: worst.resource,
      utilization: worst.utilization,
    };
    if (Number.isFinite(worst.utilization)) {
      if (finite === null || worst.utilization > finite.utilization) {
        finite = candidate;
      }
    } else {
      infinite ??= candidate;
    }
  }
  // An infinite utilization is usually a symptom (a caller holding slots while something
  // downstream cannot keep up), so a resource with a finite figure is reported first.
  return finite ?? infinite;
}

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
