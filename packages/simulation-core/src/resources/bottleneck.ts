import {
  classifyUtilization,
  type BottleneckReport,
  type NodeMetrics,
  type ResourceKind,
  type ResourceUsage,
  type UtilizationStatus,
} from "../contracts";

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
